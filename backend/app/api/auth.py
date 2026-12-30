import uuid
import time
from datetime import datetime, timezone
from flask import jsonify, request, g, current_app
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from app.api import api_v1
from app.auth.supabase_client import supabase_auth
from app.auth.utils import (
    validate_email_format,
    validate_password_strength,
    validate_phone_format,
)
from app.auth.decorators import require_auth
from app.models import User, CustomerLoginLog, log_customer_activity
from app.extensions import db, limiter
from app.errors import APIException


def _db_query(query_fn, retry_delay: float = 2.0):
    """Execute a DB query callable, retrying once after a short delay on failure.

    Handles transient SQLAlchemy connection errors that occur when Render's
    free-tier backend wakes from sleep and the DB connection pool re-initialises.
    All exceptions on the second attempt propagate to the caller.
    """
    try:
        return query_fn()
    except APIException:
        raise
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
        time.sleep(retry_delay)
        return query_fn()



@api_v1.route("/auth/signup", methods=["POST"])
@limiter.limit("8 per minute; 30 per hour")
def signup():
    """Customer signup endpoint via Supabase Auth."""
    data = request.get_json() or {}
    email = validate_email_format(data.get("email"))
    password = validate_password_strength(data.get("password"))
    name = (data.get("name") or "").strip()
    phone = validate_phone_format(data.get("phone")) or ""

    if not name or len(name) > 120:
        raise APIException("Name is required and must be 120 characters or fewer", status_code=400, code="VALIDATION_ERROR")

    # Check if user email or phone already exists locally in DB
    # _db_query retries once after 2s if the connection fails (Render cold start)
    try:
        existing_user = _db_query(lambda: User.query.filter_by(email=email).first())
        if existing_user:
            raise APIException("User with this email already exists", status_code=400, code="EMAIL_EXISTS")

        if phone:
            existing_phone = _db_query(lambda: User.query.filter(User.phone == phone, User.phone != "").first())
            if existing_phone:
                raise APIException("User with this phone number already exists", status_code=400, code="PHONE_EXISTS")
    except APIException:
        raise
    except Exception as exc:
        db.session.rollback()
        try:
            current_app.logger.error(f"Database error during signup pre-check for {email}: {exc}", exc_info=True)
        except Exception:
            pass
        raise APIException(
            "Service temporarily unavailable. Please try again in a moment.",
            status_code=503,
            code="SERVICE_UNAVAILABLE",
        )

    # Call Supabase Auth Signup
    supabase_response = supabase_auth.signup(
        email=email,
        password=password,
        user_metadata={"name": name, "phone": phone},
    )

    supabase_user = supabase_response.get("user") if isinstance(supabase_response, dict) else None
    if not supabase_user or not isinstance(supabase_user, dict):
        supabase_user = supabase_response if isinstance(supabase_response, dict) and "id" in supabase_response else {}

    supabase_uid = supabase_user.get("id")

    if not supabase_uid:
        raise APIException("Failed to obtain Auth User UUID from Supabase", status_code=500, code="SUPABASE_ERROR")

    # Create or update local user profile record cleanly in PostgreSQL
    try:
        user = _db_query(lambda: User.query.filter(
            or_(User.id == supabase_uid, User.supabase_uid == supabase_uid, User.email == email)
        ).first())
    except APIException:
        raise
    except Exception as exc:
        db.session.rollback()
        try:
            current_app.logger.error(f"Database error during signup user lookup for {email}: {exc}", exc_info=True)
        except Exception:
            pass
        raise APIException(
            "Service temporarily unavailable. Please try again in a moment.",
            status_code=503,
            code="SERVICE_UNAVAILABLE",
        )
    if not user:
        user = User(
            id=supabase_uid,
            supabase_uid=supabase_uid,
            name=name,
            email=email,
            phone=phone,
            role="customer",
            status="Active",
        )
        db.session.add(user)
    else:
        user.name = name
        user.email = email
        user.phone = phone
        user.supabase_uid = supabase_uid
        user.status = "Active"

    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        try:
            current_app.logger.warning(f"IntegrityError during signup for {email}: {exc}")
        except Exception:
            pass
        # This typically means a duplicate email/phone constraint violation;
        # the Supabase user was created but the local profile already exists.
        # Treat it as an existing-account scenario rather than a 500.
        raise APIException(
            "An account with this email or phone number already exists.",
            status_code=400,
            code="EMAIL_EXISTS",
        )
    except Exception as exc:
        db.session.rollback()
        try:
            current_app.logger.error(f"Failed to save customer profile: {exc}", exc_info=True)
        except Exception:
            pass
        raise APIException(
            "Failed to save your profile. Please try again.",
            status_code=500,
            code="DATABASE_ERROR",
        )

    log_customer_activity(user.id, "account_registered", "user", user.id, {"role": user.role})

    return jsonify({
        "success": True,
        "message": "Account created successfully.",
        "data": {
            "user_id": user.id,
            "email": user.email,
            "name": user.name,
            "phone": user.phone,
            "role": user.role,
        }
    }), 201


@api_v1.route("/auth/login", methods=["POST"])
@limiter.limit("10 per minute; 60 per hour")
def login():
    """User authentication endpoint via Supabase Auth."""
    data = request.get_json() or {}
    email = validate_email_format(data.get("email"))
    password = data.get("password")

    if not password or not isinstance(password, str) or len(password) > 128:
        raise APIException("Invalid email address or password", status_code=400, code="VALIDATION_ERROR")

    try:
        user = _db_query(lambda: User.query.filter_by(email=email).first())
    except APIException:
        raise
    except Exception as exc:
        db.session.rollback()
        try:
            current_app.logger.error(f"Database error during login user lookup: {type(exc).__name__}", exc_info=True)
        except Exception:
            pass
        raise APIException(
            "Service temporarily unavailable. Please try again in a moment.",
            status_code=503,
            code="SERVICE_UNAVAILABLE",
        )

    # Authenticate with Supabase Auth FIRST so account status is never revealed before verifying credentials
    auth_data = supabase_auth.login(email=email, password=password)

    if user and not user.is_active:
        log_customer_activity(user.id, "login_blocked", "user", user.id, {"reason": "account_disabled"})
        raise APIException("Your account has been deactivated", status_code=403, code="ACCOUNT_DISABLED")

    access_token = auth_data.get("access_token")
    refresh_token = auth_data.get("refresh_token")
    expires_in = auth_data.get("expires_in")
    supabase_user_info = auth_data.get("user")
    if not supabase_user_info or not isinstance(supabase_user_info, dict):
        supabase_user_info = auth_data if isinstance(auth_data, dict) and "id" in auth_data else {}

    supabase_uid = supabase_user_info.get("id")

    if not user and supabase_uid:
        try:
            user = _db_query(lambda: User.query.filter(
                or_(User.supabase_uid == supabase_uid, User.id == supabase_uid, User.email == email)
            ).first())
        except APIException:
            raise
        except Exception as exc:
            db.session.rollback()
            try:
                current_app.logger.error(f"Database error during login Supabase UID lookup for {email}: {exc}", exc_info=True)
            except Exception:
                pass
            raise APIException(
                "Service temporarily unavailable. Please try again in a moment.",
                status_code=503,
                code="SERVICE_UNAVAILABLE",
            )

    if not user:
        user_metadata = supabase_user_info.get("user_metadata") or {}
        user = User(
            id=supabase_uid or str(uuid.uuid4()),
            supabase_uid=supabase_uid,
            email=email,
            name=user_metadata.get("name") or email.split("@")[0],
            phone=user_metadata.get("phone") or "",
            role="customer",
            status="Active",
        )
        try:
            db.session.add(user)
            db.session.commit()
        except IntegrityError as exc:
            db.session.rollback()
            try:
                current_app.logger.warning(f"IntegrityError creating local user during login for {email}: {exc}")
            except Exception:
                pass
            user = User.query.filter(
                or_(User.supabase_uid == supabase_uid, User.email == email)
            ).first()
        except Exception as exc:
            db.session.rollback()
            try:
                current_app.logger.warning(f"Error creating local user profile during login: {exc}")
            except Exception:
                pass
            user = User.query.filter(
                or_(User.supabase_uid == supabase_uid, User.email == email)
            ).first()
    else:
        try:
            if not user.supabase_uid and supabase_uid:
                user.supabase_uid = supabase_uid
            if user.phone is None:
                user.phone = ""
            db.session.commit()
        except Exception:
            db.session.rollback()

    if user and not user.is_active:
        raise APIException("Your account has been deactivated", status_code=403, code="ACCOUNT_DISABLED")

    # Record login audit log
    if user:
        try:
            log_entry = CustomerLoginLog(
                user_id=user.id,
                user_name=user.name,
                user_email=user.email,
                day_of_week=datetime.now(timezone.utc).strftime("%A"),
            )
            db.session.add(log_entry)
            db.session.commit()
        except Exception:
            db.session.rollback()
        log_customer_activity(user.id, "login_success", "user", user.id, {"role": user.role})

    return jsonify({
        "success": True,
        "message": "Login successful",
        "data": {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
            "expires_in": expires_in,
            "user": {
                "id": user.id if user else supabase_uid,
                "email": user.email if user else email,
                "name": user.name if user else email.split("@")[0],
                "phone": (user.phone if user else "") or "",
                "role": user.role if user else "customer",
            }
        }
    }), 200


@api_v1.route("/auth/logout", methods=["POST"])
@require_auth
def logout():
    """Logout session endpoint via Supabase Auth."""
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split()[1] if " " in auth_header else ""
    supabase_auth.logout(token)
    if getattr(g, "current_user", None):
        log_customer_activity(g.current_user.id, "logout", "user", g.current_user.id)
    return jsonify({
        "success": True,
        "message": "Logged out successfully"
    }), 200


def _resolve_reset_redirect_url(requested_url: str | None) -> str:
    """Allow-list password reset redirect URLs so links land on reset-password.html safely."""
    import re
    from urllib.parse import urlparse

    default_url = "https://likshora.com/pages/auth/reset-password.html"
    if not requested_url or not isinstance(requested_url, str):
        return default_url

    candidate = requested_url.strip()
    try:
        parsed = urlparse(candidate)
    except Exception:
        return default_url

    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return default_url

    host = (parsed.hostname or "").lower()
    path = parsed.path or ""

    is_reset_path = path in ("/pages/auth/reset-password.html", "/pages/auth/reset-password")
    is_allowed_host = (
        host in ("likshora.com", "www.likshora.com", "localhost", "127.0.0.1")
        or bool(re.match(r"^[a-z0-9-]+\.vercel\.app$", host))
    )

    if is_allowed_host and is_reset_path:
        return f"{parsed.scheme}://{parsed.netloc}{path}"

    return default_url


@api_v1.route("/auth/reset-password", methods=["POST"])
@limiter.limit("5 per minute; 15 per hour")
def reset_password():
    """Trigger password recovery email via Supabase Auth with neutral response."""
    data = request.get_json() or {}
    email = validate_email_format(data.get("email"))
    redirect_to = _resolve_reset_redirect_url(data.get("redirect_to") or data.get("redirectTo"))
    try:
        supabase_auth.recover_password(email, redirect_to=redirect_to)
    except APIException as exc:
        if exc.status_code == 429:
            raise
        # Neutral response avoids disclosing whether an account exists
    return jsonify({
        "success": True,
        "message": "If an account exists for this email, a password reset link has been sent."
    }), 200


@api_v1.route("/auth/resend-verification", methods=["POST"])
@limiter.limit("10 per minute")
def resend_verification():
    """Resend verification endpoint stub."""
    return jsonify({
        "success": True,
        "message": "Email verification is not required."
    }), 200


@api_v1.route("/auth/update-password", methods=["POST"])
@limiter.limit("10 per minute")
def update_password():
    """Update password inside Supabase Auth using the authenticated recovery token."""
    data = request.get_json() or {}
    access_token = (data.get("access_token") or "").strip()
    token_hash = (data.get("token_hash") or "").strip()
    new_password = validate_password_strength(data.get("password"))

    if not access_token and token_hash:
        verified = supabase_auth.verify_recovery_token_hash(token_hash, "recovery")
        access_token = (verified.get("access_token") or "").strip()

    if not access_token:
        raise APIException(
            "Invalid or expired password reset link. Please request a new reset link.",
            status_code=401,
            code="INVALID_RECOVERY_TOKEN",
        )

    supabase_auth.update_password_with_token(access_token, new_password)

    # Revoke the recovery session immediately so the reset link cannot be reused
    try:
        supabase_auth.logout(access_token)
    except Exception:
        pass

    return jsonify({
        "success": True,
        "message": "Password updated successfully. You can now log in with your new password."
    }), 200


@api_v1.route("/auth/me", methods=["GET"])
@require_auth
def me():
    """Retrieve authenticated user details."""
    user = g.current_user
    return jsonify({
        "success": True,
        "data": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "phone": user.phone or "",
            "role": user.role,
            "is_active": user.is_active,
            "created_at": user.created_at.isoformat() if getattr(user, "created_at", None) else None,
        }
    }), 200


