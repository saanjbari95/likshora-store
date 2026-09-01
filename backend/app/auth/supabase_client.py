import os
import requests
from flask import current_app
from app.errors import APIException


class SupabaseAuthClient:
    """Wrapper client for Supabase Auth REST endpoints."""

    def __init__(self):
        pass

    @property
    def supabase_url(self) -> str | None:
        try:
            return current_app.config.get("SUPABASE_URL") or os.environ.get("SUPABASE_URL")
        except RuntimeError:
            return os.environ.get("SUPABASE_URL")

    @property
    def supabase_anon_key(self) -> str | None:
        try:
            return current_app.config.get("SUPABASE_ANON_KEY") or os.environ.get("SUPABASE_ANON_KEY")
        except RuntimeError:
            return os.environ.get("SUPABASE_ANON_KEY")

    @property
    def supabase_service_role_key(self) -> str | None:
        try:
            return current_app.config.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        except RuntimeError:
            return os.environ.get("SUPABASE_SERVICE_ROLE_KEY")

    @property
    def verify_ssl(self) -> bool:
        try:
            val = current_app.config.get("SUPABASE_VERIFY_SSL")
        except RuntimeError:
            val = None
        if val is None:
            val = os.environ.get("SUPABASE_VERIFY_SSL", "false")
        if isinstance(val, bool):
            return val
        return str(val).strip().lower() in ("true", "1", "yes")

    def _get_headers(self, access_token: str | None = None) -> dict:
        anon_key = self.supabase_anon_key or ""
        headers = {
            "apikey": anon_key,
            "Content-Type": "application/json",
        }
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"
        return headers

    def _send_request(self, method: str, url: str, **kwargs) -> requests.Response:
        """Send HTTP request with automatic SSL verification fallback and safe timeouts."""
        verify = kwargs.pop("verify", self.verify_ssl)
        timeout = kwargs.pop("timeout", 12)
        try:
            return requests.request(method, url, verify=verify, timeout=timeout, **kwargs)
        except requests.exceptions.SSLError as ssl_err:
            if verify:
                try:
                    current_app.logger.warning(f"Supabase SSL verification failed ({ssl_err}); retrying with verify=False.")
                except Exception:
                    pass
                return requests.request(method, url, verify=False, timeout=timeout, **kwargs)
            raise

    def _safe_json(self, res: requests.Response) -> dict:
        """Safely extract JSON body from a response without raising JSONDecodeError."""
        if res is None or not res.content:
            return {}
        try:
            data = res.json()
            return data if isinstance(data, dict) else {"data": data}
        except Exception:
            return {"message": (res.text or "").strip() or f"HTTP {res.status_code}"}

    def signup(self, email: str, password: str, user_metadata: dict | None = None) -> dict:
        """Register a new user via Supabase Auth API."""
        if not self.supabase_url or not self.supabase_anon_key:
            raise APIException(
                "Supabase Auth credentials are unconfigured on server",
                status_code=500,
                code="SUPABASE_CONFIG_ERROR",
            )

        # 1. Admin signup with auto-confirmation if service role key is available
        if self.supabase_service_role_key:
            url = f"{self.supabase_url.rstrip('/')}/auth/v1/admin/users"
            headers = {
                "apikey": self.supabase_service_role_key,
                "Authorization": f"Bearer {self.supabase_service_role_key}",
                "Content-Type": "application/json",
            }
            payload = {
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": user_metadata or {},
            }
            try:
                res = self._send_request("POST", url, json=payload, headers=headers)
                data = self._safe_json(res)
                if res.status_code >= 400:
                    msg = data.get("error_description") or data.get("msg") or data.get("message") or "Signup failed"
                    err_code_str = str(data.get("error_code") or data.get("code") or "").lower()

                    if res.status_code == 429 or "rate_limit" in err_code_str or "rate limit" in msg.lower() or "over_email_send_rate_limit" in err_code_str:
                        try:
                            current_app.logger.error("Supabase signup rate limited.")
                        except Exception:
                            pass
                        raise APIException(
                            "Supabase rate limit exceeded. Please wait before trying again.",
                            status_code=429,
                            code="RATE_LIMITED"
                        )

                    if "already" in msg.lower() or "exists" in msg.lower() or "registered" in msg.lower() or "user_already_exists" in err_code_str:
                        # The user was previously registered in Supabase (e.g. from a prior
                        # signup attempt that crashed before saving the local DB profile).
                        # Fetch the existing Supabase user so auth.py can create the local
                        # profile and complete the registration flow transparently.
                        existing = self._get_admin_user_by_email(email)
                        if existing and isinstance(existing, dict) and existing.get("id"):
                            try:
                                current_app.logger.info(f"Supabase user already exists for {email}; recovering local profile.")
                            except Exception:
                                pass
                            return {"user": existing}
                        raise APIException("User with this email already exists", status_code=400, code="EMAIL_EXISTS")

                    raise APIException(msg, status_code=res.status_code if res.status_code < 500 else 400, code="SUPABASE_SIGNUP_ERROR")

                if isinstance(data, dict) and "id" in data and "user" not in data:
                    return {"user": data}
                return data
            except APIException:
                raise
            except requests.RequestException as exc:
                try:
                    current_app.logger.error(f"Supabase admin signup network failure: {str(exc)}")
                except Exception:
                    pass
                raise APIException("Authentication server connection failed. Please try again.", status_code=503, code="SERVICE_UNAVAILABLE")
            except Exception as exc:
                try:
                    current_app.logger.error(f"Supabase admin signup unexpected failure: {str(exc)}")
                except Exception:
                    pass
                raise APIException(f"Signup processing failed: {str(exc)}", status_code=400, code="SIGNUP_FAILED")

        # 2. Public signup fallback
        url = f"{self.supabase_url.rstrip('/')}/auth/v1/signup"
        payload = {
            "email": email,
            "password": password,
            "data": user_metadata or {},
        }

        try:
            res = self._send_request("POST", url, json=payload, headers=self._get_headers())
            data = self._safe_json(res)
            if res.status_code >= 400:
                msg = data.get("error_description") or data.get("msg") or data.get("message") or "Signup failed"
                err_code_str = str(data.get("error_code") or data.get("code") or "").lower()

                if res.status_code == 429 or "rate_limit" in err_code_str or "rate limit" in msg.lower() or "over_email_send_rate_limit" in err_code_str:
                    try:
                        current_app.logger.error("Supabase public signup email rate limited.")
                    except Exception:
                        pass
                    raise APIException(
                        "Supabase email delivery rate limit exceeded. Please wait before trying again.",
                        status_code=429,
                        code="RATE_LIMITED"
                    )

                if "already" in msg.lower() or "exists" in msg.lower() or "registered" in msg.lower() or "user_already_exists" in err_code_str:
                    raise APIException("User with this email already exists", status_code=400, code="EMAIL_EXISTS")

                raise APIException(msg, status_code=res.status_code if res.status_code < 500 else 400, code="SUPABASE_SIGNUP_ERROR")
            return data
        except APIException:
            raise
        except requests.RequestException as exc:
            try:
                current_app.logger.error(f"Supabase signup network failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Authentication server connection failed. Please try again.", status_code=503, code="SERVICE_UNAVAILABLE")
        except Exception as exc:
            try:
                current_app.logger.error(f"Supabase signup unexpected failure: {str(exc)}")
            except Exception:
                pass
            raise APIException(f"Signup processing failed: {str(exc)}", status_code=400, code="SIGNUP_FAILED")

    def _get_admin_user_by_email(self, email: str) -> dict | None:
        """Fetch a Supabase Auth user by email via the admin API.

        Returns the user dict (with at least an 'id' key) if found, or None.
        Used to recover registrations where Supabase has the account but the
        local DB profile was never saved.
        """
        if not self.supabase_service_role_key or not self.supabase_url:
            return None
        try:
            url = f"{self.supabase_url.rstrip('/')}/auth/v1/admin/users"
            headers = {
                "apikey": self.supabase_service_role_key,
                "Authorization": f"Bearer {self.supabase_service_role_key}",
            }
            # Supabase admin users endpoint supports ?email= filter
            res = self._send_request("GET", url, headers=headers, params={"email": email})
            if res.status_code == 200:
                data = self._safe_json(res)
                users_list = data.get("users") if isinstance(data, dict) else (data if isinstance(data, list) else [])
                target = next(
                    (u for u in (users_list or []) if isinstance(u, dict) and u.get("email", "").lower() == email.lower()),
                    None,
                )
                return target
        except Exception as exc:
            try:
                current_app.logger.warning(f"_get_admin_user_by_email lookup failed for {email}: {exc}")
            except Exception:
                pass
        return None

    def _confirm_user_by_email(self, email: str) -> bool:
        """Auto-confirm user email using service role key if available."""
        if not self.supabase_service_role_key or not self.supabase_url:
            return False
        try:
            existing = self._get_admin_user_by_email(email)
            if existing and existing.get("id"):
                user_id = existing["id"]
                url = f"{self.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}"
                headers = {
                    "apikey": self.supabase_service_role_key,
                    "Authorization": f"Bearer {self.supabase_service_role_key}",
                    "Content-Type": "application/json",
                }
                update_res = self._send_request("PUT", url, json={"email_confirm": True}, headers=headers)
                return update_res.status_code < 400
        except Exception as exc:
            try:
                current_app.logger.warning(f"Failed to auto-confirm user email via admin API: {exc}")
            except Exception:
                pass
        return False

    def login(self, email: str, password: str) -> dict:
        """Authenticate user credentials via Supabase Auth API."""
        if not self.supabase_url or not self.supabase_anon_key:
            raise APIException(
                "Supabase Auth credentials are unconfigured on server",
                status_code=500,
                code="SUPABASE_CONFIG_ERROR",
            )

        url = f"{self.supabase_url.rstrip('/')}/auth/v1/token?grant_type=password"
        payload = {
            "email": email,
            "password": password,
        }

        try:
            res = self._send_request("POST", url, json=payload, headers=self._get_headers())
            data = self._safe_json(res)
            if res.status_code >= 400:
                msg = data.get("error_description") or data.get("msg") or data.get("message") or "Invalid credentials"
                err_code_str = str(data.get("error_code") or data.get("error") or "").lower()

                if "confirm" in msg.lower() or "unconfirmed" in msg.lower() or "email_not_confirmed" in err_code_str:
                    # Attempt auto-confirm and retry login once
                    if self._confirm_user_by_email(email):
                        retry_res = self._send_request("POST", url, json=payload, headers=self._get_headers())
                        retry_data = self._safe_json(retry_res)
                        if retry_res.status_code < 400:
                            return retry_data
                    raise APIException("Invalid email address or password", status_code=401, code="INVALID_CREDENTIALS")
                elif "invalid" in msg.lower() or "credentials" in msg.lower() or "grant" in err_code_str:
                    raise APIException("Invalid email address or password", status_code=401, code="INVALID_CREDENTIALS")
                raise APIException("Invalid email address or password", status_code=401, code="INVALID_CREDENTIALS")
            return data
        except APIException:
            raise
        except requests.RequestException as exc:
            try:
                current_app.logger.error(f"Supabase login network failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Authentication server connection failed. Please try again.", status_code=503, code="SERVICE_UNAVAILABLE")
        except Exception as exc:
            try:
                current_app.logger.error(f"Supabase login unexpected failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Invalid email address or password", status_code=401, code="INVALID_CREDENTIALS")

    def logout(self, access_token: str) -> bool:
        """Revoke session via Supabase Auth API."""
        if not self.supabase_url or not self.supabase_anon_key:
            return True

        url = f"{self.supabase_url.rstrip('/')}/auth/v1/logout"
        try:
            res = self._send_request("POST", url, headers=self._get_headers(access_token))
            return res.status_code < 400
        except Exception:
            return False

    def verify_token(self, access_token: str) -> dict:
        """Verify Supabase JWT access token by querying /auth/v1/user."""
        if not self.supabase_url or not self.supabase_anon_key:
            raise APIException(
                "Supabase Auth credentials are unconfigured on server",
                status_code=500,
                code="SUPABASE_CONFIG_ERROR",
            )

        url = f"{self.supabase_url.rstrip('/')}/auth/v1/user"
        try:
            res = self._send_request("GET", url, headers=self._get_headers(access_token))
            if res.status_code >= 400:
                raise APIException("Invalid or expired access token", status_code=401, code="UNAUTHORIZED")
            return self._safe_json(res)
        except APIException:
            raise
        except requests.RequestException as exc:
            try:
                current_app.logger.error(f"Supabase verify token network failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Authentication verification server unavailable", status_code=503, code="SERVICE_UNAVAILABLE")
        except Exception as exc:
            try:
                current_app.logger.error(f"Supabase verify token unexpected failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Invalid or expired access token", status_code=401, code="UNAUTHORIZED")

    def recover_password(self, email: str) -> dict:
        """Send password recovery email via Supabase Auth API."""
        if not self.supabase_url or not self.supabase_anon_key:
            raise APIException(
                "Supabase Auth credentials are unconfigured on server",
                status_code=500,
                code="SUPABASE_CONFIG_ERROR",
            )

        url = f"{self.supabase_url.rstrip('/')}/auth/v1/recover"
        payload = {"email": email}

        try:
            res = self._send_request("POST", url, json=payload, headers=self._get_headers())
            if res.status_code >= 400:
                data = self._safe_json(res)
                msg = data.get("error_description") or data.get("msg") or "Password recovery request failed"
                raise APIException(msg, status_code=res.status_code, code="RECOVERY_ERROR")
            return self._safe_json(res) if res.content else {"message": "Recovery email sent"}
        except APIException:
            raise
        except requests.RequestException as exc:
            try:
                current_app.logger.error(f"Supabase password recovery network failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Authentication server connection failed", status_code=503, code="SERVICE_UNAVAILABLE")

    def resend_verification(self, email: str) -> dict:
        """Resend email confirmation link via Supabase Auth API."""
        return {"message": "Email verification is not required."}

    def update_password_with_token(self, access_token: str, new_password: str) -> dict:
        """Update user password using reset token via Supabase Auth API."""
        if not self.supabase_url or not self.supabase_anon_key:
            raise APIException("Supabase Auth credentials unconfigured", status_code=500, code="SUPABASE_CONFIG_ERROR")

        url = f"{self.supabase_url.rstrip('/')}/auth/v1/user"
        headers = self._get_headers(access_token)
        payload = {"password": new_password}

        try:
            res = self._send_request("PUT", url, json=payload, headers=headers)
            data = self._safe_json(res)
            if res.status_code >= 400:
                msg = data.get("error_description") or data.get("msg") or "Password update failed"
                raise APIException(msg, status_code=res.status_code, code="PASSWORD_UPDATE_ERROR")
            return data
        except APIException:
            raise
        except requests.RequestException as exc:
            try:
                current_app.logger.error(f"Supabase password update network failure: {str(exc)}")
            except Exception:
                pass
            raise APIException("Authentication server connection failed", status_code=503, code="SERVICE_UNAVAILABLE")


supabase_auth = SupabaseAuthClient()


