import uuid
from datetime import datetime, timezone
from app.extensions import db
from app.models.base import TimestampMixin


class User(db.Model, TimestampMixin):
    """User profile model representing customers and administrators."""

    __tablename__ = "users"

    id = db.Column(db.String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    supabase_uid = db.Column(db.String(64), unique=True, index=True, nullable=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255), unique=True, index=True, nullable=False)
    phone = db.Column(db.String(20), nullable=True)
    password_hash = db.Column(db.String(255), nullable=True)
    role = db.Column(db.String(20), default="customer", nullable=False)
    status = db.Column(db.String(20), default="Active", nullable=False)

    # Relationships
    addresses = db.relationship("Address", back_populates="user", cascade="all, delete-orphan")
    cart_items = db.relationship("CartItem", back_populates="user", cascade="all, delete-orphan")
    wishlist_items = db.relationship("WishlistItem", back_populates="user", cascade="all, delete-orphan")
    orders = db.relationship("Order", back_populates="user")
    coupon_usages = db.relationship("CouponUsage", back_populates="user")
    login_logs = db.relationship("CustomerLoginLog", back_populates="user", cascade="all, delete-orphan")
    search_history = db.relationship("SearchHistory", back_populates="user", cascade="all, delete-orphan")
    reviews = db.relationship("Review", back_populates="user", cascade="all, delete-orphan")

    def __init__(self, **kwargs):
        if "supabase_uid" in kwargs and kwargs["supabase_uid"] and "id" not in kwargs:
            kwargs["id"] = kwargs["supabase_uid"]
        if "phone" not in kwargs or kwargs["phone"] is None:
            kwargs["phone"] = ""
        kwargs.pop("email_verified", None)
        kwargs.pop("is_verified", None)
        super().__init__(**kwargs)

    @property
    def is_active(self) -> bool:
        return self.status == "Active"

    @is_active.setter
    def is_active(self, value: bool):
        self.status = "Active" if value else "Blocked"

    def __repr__(self):
        return f"<User {self.email} ({self.status})>"


class CustomerLoginLog(db.Model):
    """Audit log for user login attempts."""

    __tablename__ = "customer_login_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.String(64),
        db.ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    timestamp = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=True,
    )
    user_name = db.Column(db.String(100), nullable=True)
    user_email = db.Column(db.String(255), nullable=True)
    day_of_week = db.Column(db.String(20), nullable=True)

    def __init__(
        self,
        user_id: str | None = None,
        user_name: str | None = None,
        user_email: str | None = None,
        day_of_week: str | None = None,
    ):
        self.user_id = user_id
        self.user_name = user_name
        self.user_email = user_email
        self.day_of_week = day_of_week

    # Relationship
    user = db.relationship("User", back_populates="login_logs")

    @property
    def login_at(self):
        return self.timestamp

    @property
    def success(self):
        return True

    def __repr__(self):
        return f"<CustomerLoginLog User:{self.user_id} Email:{self.user_email}>"


class CustomerActivityLog(db.Model):
    """Safe customer activity audit trail (no passwords, tokens, or payment secrets)."""

    __tablename__ = "customer_activity_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.String(64),
        db.ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    event_type = db.Column(db.String(60), index=True, nullable=False)
    entity_type = db.Column(db.String(40), nullable=True)
    entity_id = db.Column(db.String(64), nullable=True)
    metadata_json = db.Column(db.Text, nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )

    user = db.relationship("User")

    def __repr__(self):
        return f"<CustomerActivityLog {self.event_type} User:{self.user_id}>"


def log_customer_activity(user_id, event_type: str, entity_type: str | None = None, entity_id=None, metadata: dict | None = None):
    """Best-effort safe activity logger; never stores sensitive credentials or breaks main flows."""
    import json
    blocked_keys = {"password", "password_hash", "token", "access_token", "refresh_token", "secret", "cvv", "card_number", "pin", "signature"}
    safe_meta = None
    if isinstance(metadata, dict):
        cleaned = {k: v for k, v in metadata.items() if str(k).lower() not in blocked_keys}
        if cleaned:
            safe_meta = json.dumps(cleaned)[:2000]
    try:
        entry = CustomerActivityLog(
            user_id=str(user_id) if user_id is not None else None,
            event_type=str(event_type)[:60],
            entity_type=str(entity_type)[:40] if entity_type else None,
            entity_id=str(entity_id)[:64] if entity_id is not None else None,
            metadata_json=safe_meta,
        )
        db.session.add(entry)
        db.session.commit()
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
