import os
import re
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env file
base_dir = Path(__file__).resolve().parent.parent
load_dotenv(base_dir / ".env")


def normalize_database_url(url: str | None) -> str:
    """Normalize postgres:// and postgresql:// URIs to postgresql+psycopg2://.
    SQLAlchemy 2.1+ defaults bare postgresql:// to psycopg (v3), while this project
    installs psycopg2-binary (v2). Explicit dialect works on both SQLAlchemy 2.0 and 2.1.
    """
    if not url or not url.strip():
        return "postgresql+psycopg2://unconfigured_user:unconfigured_pass@localhost:5432/unconfigured_db"
    url = url.strip()
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg2://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return url


def parse_cors_origins(origins_str: str | None) -> list:
    """Parse comma-separated CORS origins string or return strict allowlisted origins.
    Never allows 'null' or wildcard '*' origins with credentials.
    """
    default_origins = [
        "https://likshora.com",
        "https://www.likshora.com",
        re.compile(r"^https://[a-z0-9-]+\.likshora\.com$"),
        "https://likshora.vercel.app",
        "https://likshora-store.vercel.app",
        "https://likshora-store.onrender.com",
    ]
    if not origins_str:
        return default_origins
    origins = list(default_origins)
    for origin in origins_str.split(","):
        o = origin.strip().rstrip("/")
        if not o or o == "*" or o.lower() == "null":
            continue
        if "*" in o:
            # Restrict wildcard patterns to explicit subdomains only (must include a dot after scheme)
            if re.match(r"^https://\*\.[a-z0-9-]+\.[a-z]{2,}$", o, re.IGNORECASE):
                pattern = "^" + re.escape(o).replace(r"\*", "[a-z0-9-]+") + "$"
                origins.append(re.compile(pattern, re.IGNORECASE))
            continue
        if o.startswith("https://") or o.startswith("http://localhost:") or o.startswith("http://127.0.0.1:"):
            if o not in origins:
                origins.append(o)
    return origins


class Config:
    """Base application configuration."""

    SECRET_KEY = os.environ.get("SECRET_KEY", "likshora-dev-secret-key-change-in-production")
    FLASK_ENV = os.environ.get("FLASK_ENV", "development")
    DEBUG = False
    TESTING = False

    # Enforce hard request body limit (55MB to allow up to 50MB video uploads)
    MAX_CONTENT_LENGTH = 55 * 1024 * 1024

    # Database Configuration
    DATABASE_URL = os.environ.get("DATABASE_URL")
    SQLALCHEMY_DATABASE_URI = normalize_database_url(DATABASE_URL)
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "pool_timeout": 20,         # Wait max 20s for a connection from pool before failing
        "connect_args": {
            "connect_timeout": 10,  # TCP connection timeout in seconds
        },
    }

    # Supabase Platform Credentials (SSL verification enabled by default)
    SUPABASE_URL = os.environ.get("SUPABASE_URL")
    SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY")
    SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    SUPABASE_VERIFY_SSL = os.environ.get("SUPABASE_VERIFY_SSL", "true").lower() in ("true", "1", "yes")

    # CORS Configuration
    CORS_ORIGINS = parse_cors_origins(os.environ.get("CORS_ORIGINS"))

    # Razorpay Payment Gateway Credentials
    RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
    RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
    RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    RAZORPAY_CURRENCY = os.environ.get("RAZORPAY_CURRENCY", "INR")

    # Shiprocket Shipping Integration Credentials
    SHIPROCKET_EMAIL = os.environ.get("SHIPROCKET_EMAIL", "")
    SHIPROCKET_PASSWORD = os.environ.get("SHIPROCKET_PASSWORD", "")
    SHIPROCKET_BASE_URL = os.environ.get("SHIPROCKET_BASE_URL", "https://apiv2.shiprocket.in/v1/external").rstrip("/")
    SHIPROCKET_WEBHOOK_TOKEN = os.environ.get("SHIPROCKET_WEBHOOK_TOKEN", "")
    SHIPROCKET_PICKUP_LOCATION = os.environ.get("SHIPROCKET_PICKUP_LOCATION", "Primary")
    SHIPROCKET_DEFAULT_LENGTH = float(os.environ.get("SHIPROCKET_DEFAULT_LENGTH", 10))
    SHIPROCKET_DEFAULT_BREADTH = float(os.environ.get("SHIPROCKET_DEFAULT_BREADTH", 10))
    SHIPROCKET_DEFAULT_HEIGHT = float(os.environ.get("SHIPROCKET_DEFAULT_HEIGHT", 10))
    SHIPROCKET_DEFAULT_WEIGHT = float(os.environ.get("SHIPROCKET_DEFAULT_WEIGHT", 0.5))


class DevelopmentConfig(Config):
    """Development environment configuration."""

    DEBUG = True


class TestingConfig(Config):
    """Testing environment configuration."""

    TESTING = True
    DEBUG = True
    TEST_DB_URL = os.environ.get("TEST_DATABASE_URL")
    if TEST_DB_URL and TEST_DB_URL.strip():
        SQLALCHEMY_DATABASE_URI = normalize_database_url(TEST_DB_URL)
    else:
        SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
        SQLALCHEMY_ENGINE_OPTIONS = {}



class ProductionConfig(Config):
    """Production environment configuration with strict secret validation."""

    DEBUG = False
    TESTING = False

    @classmethod
    def validate_production_secrets(cls):
        """Verify that insecure development fallback keys are not active in production."""
        secret_key = os.environ.get("SECRET_KEY")
        if not secret_key or secret_key.strip() in [
            "likshora-dev-secret-key-change-in-production",
            "secret",
            "123456",
            "change-me",
        ]:
            raise RuntimeError("CRITICAL SECURITY RISK: Insecure or default SECRET_KEY configured in Production mode!")


config_by_name = {
    "development": DevelopmentConfig,
    "testing": TestingConfig,
    "production": ProductionConfig,
    "default": DevelopmentConfig,
}
