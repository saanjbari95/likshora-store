import re
from urllib.parse import urlparse
from app.errors import APIException


def validate_email_format(email: str | None) -> str:
    """Validate email format and RFC max length."""
    if not email or not isinstance(email, str) or not email.strip():
        raise APIException("Email is required", status_code=400, code="VALIDATION_ERROR")
    email = email.strip().lower()
    if len(email) > 254:
        raise APIException("Email address is too long", status_code=400, code="INVALID_EMAIL")
    pattern = r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$"
    if not re.match(pattern, email):
        raise APIException("Invalid email format", status_code=400, code="INVALID_EMAIL")
    return email


def validate_password_strength(password: str | None) -> str:
    """Validate password strength (8–128 chars, containing letters and numbers)."""
    if not password or not isinstance(password, str):
        raise APIException("Password is required", status_code=400, code="VALIDATION_ERROR")
    if len(password) < 8:
        raise APIException(
            "Password must be at least 8 characters long",
            status_code=400,
            code="WEAK_PASSWORD",
        )
    if len(password) > 128:
        raise APIException(
            "Password must be 128 characters or fewer",
            status_code=400,
            code="WEAK_PASSWORD",
        )
    if not re.search(r"[A-Za-z]", password) or not re.search(r"[0-9]", password):
        raise APIException(
            "Password must contain both letters and numbers",
            status_code=400,
            code="WEAK_PASSWORD",
        )
    return password


def validate_phone_format(phone: str | None) -> str | None:
    """Validate optional phone format."""
    if not phone or not isinstance(phone, str) or not phone.strip():
        return None
    phone = phone.strip()
    pattern = r"^\+?[0-9]{7,15}$"
    if not re.match(pattern, phone):
        raise APIException("Invalid phone number format", status_code=400, code="INVALID_PHONE")
    return phone


def validate_safe_url(url: str | None, field_name: str = "URL", allow_relative: bool = True) -> str | None:
    """Reject javascript:, vbscript:, data:text/html, and unsafe URL schemes."""
    if url is None:
        return None
    if not isinstance(url, str):
        raise APIException(f"Invalid {field_name}", status_code=400, code="INVALID_URL")
    cleaned = url.strip()
    if not cleaned:
        return ""
    if len(cleaned) > 1000:
        raise APIException(f"{field_name} exceeds maximum length", status_code=400, code="INVALID_URL")
    lower = cleaned.lower()
    if lower.startswith(("javascript:", "vbscript:", "data:text/html", "file:")):
        raise APIException(f"Unsafe {field_name} scheme is not allowed", status_code=400, code="UNSAFE_URL")
    if allow_relative and (cleaned.startswith(("#", "/", "assets/", "pages/", "./", "../"))):
        if ".." in cleaned.split("?")[0] and not cleaned.startswith("../"):
            raise APIException(f"Invalid relative {field_name}", status_code=400, code="INVALID_URL")
        return cleaned
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise APIException(f"Invalid {field_name} format", status_code=400, code="INVALID_URL")
    return cleaned
