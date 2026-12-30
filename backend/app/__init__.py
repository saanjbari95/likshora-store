import os
from flask import Flask
from app.config import config_by_name, ProductionConfig
from app.extensions import db, migrate, cors, limiter
from app.errors import register_error_handlers
from app.logging_config import setup_logging
import app.models  # noqa: F401 - Register all database models with SQLAlchemy metadata


def create_app(config_name=None) -> Flask:
    """Flask application factory."""
    if config_name is None:
        config_name = os.environ.get("FLASK_ENV", "development")

    app = Flask(__name__)
    app_config = config_by_name.get(config_name, config_by_name["default"])
    app.config.from_object(app_config)

    # Validate production secrets if running in production mode
    if config_name == "production":
        ProductionConfig.validate_production_secrets()

    # Dynamic environment binding for DATABASE_URL & SQLALCHEMY_DATABASE_URI
    if config_name != "testing":
        live_db_url = os.environ.get("DATABASE_URL")
        if live_db_url and live_db_url.strip():
            app.config["DATABASE_URL"] = live_db_url
            from app.config import normalize_database_url
            app.config["SQLALCHEMY_DATABASE_URI"] = normalize_database_url(live_db_url)


    # Initialize Logging
    setup_logging(app)
    app.logger.info(f"Starting Likshora Backend in '{config_name}' environment.")
    app.logger.info(f"Supabase Auth Configured: URL={bool(app.config.get('SUPABASE_URL'))}, Key={bool(app.config.get('SUPABASE_ANON_KEY'))}")
    app.logger.info(f"CORS Origins Count: {len(app.config.get('CORS_ORIGINS', []))}")

    # Initialize Extensions
    db.init_app(app)
    migrate.init_app(app, db)
    cors.init_app(
        app,
        resources={r"/*": {"origins": app.config.get("CORS_ORIGINS")}},
        supports_credentials=True,
        vary_header=True,       # Always send Vary: Origin — mobile browsers require this
        send_wildcard=False,    # Never send Access-Control-Allow-Origin: * with credentials
    )
    limiter.init_app(app)

    # Register Blueprints
    from app.api import api_v1
    app.register_blueprint(api_v1)

    # Register Centralized Error Handlers
    register_error_handlers(app)

    # Helper to check allowed CORS origin strictly (no 'null' origin or wildcard apps)
    def is_allowed_cors_origin(origin: str | None) -> bool:
        if not origin or not origin.strip():
            return False
        origin_clean = origin.strip().rstrip("/").lower()
        if origin_clean == "null":
            return False

        # Always allow official production domains and subdomains
        if origin_clean in (
            "https://likshora.com",
            "https://www.likshora.com",
            "https://likshora.vercel.app",
            "https://likshora-store.vercel.app",
            "https://likshora-store.onrender.com",
        ):
            return True
        if origin_clean.startswith("https://") and origin_clean.endswith(".likshora.com"):
            return True

        # Allow localhost only outside production
        if app.config.get("FLASK_ENV") != "production":
            if origin_clean.startswith("http://localhost:") or origin_clean.startswith("http://127.0.0.1:"):
                return True

        cors_origins = app.config.get("CORS_ORIGINS") or []
        for allowed in cors_origins:
            if isinstance(allowed, str):
                allowed_norm = allowed.strip().rstrip("/").lower()
                if allowed_norm and allowed_norm not in ("*", "null") and allowed_norm == origin_clean:
                    return True
            elif hasattr(allowed, "search") and allowed.search(origin_clean):
                return True
        return False

    # Assign request correlation ID & intercept OPTIONS preflight requests
    @app.before_request
    def attach_request_id_and_cors_preflight():
        import uuid
        import re
        from flask import request, make_response, g

        raw_rid = (request.headers.get("X-Request-ID") or "").strip()
        if raw_rid and re.match(r"^[a-zA-Z0-9._-]{1,64}$", raw_rid):
            g.request_id = raw_rid
        else:
            g.request_id = uuid.uuid4().hex[:16]

        if request.method == "OPTIONS":
            origin = request.headers.get("Origin")
            if origin and is_allowed_cors_origin(origin):
                response = make_response("", 200)
                response.headers["Access-Control-Allow-Origin"] = origin
                response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
                response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Accept, X-Requested-With, Origin, Idempotency-Key, X-Idempotency-Key, X-Request-ID"
                response.headers["Access-Control-Allow-Credentials"] = "true"
                response.headers["Access-Control-Max-Age"] = "86400"
                response.headers["Vary"] = "Origin"
                response.headers["X-Request-ID"] = g.request_id
                return response

    # Global HTTP Security & CORS Response Headers Handler
    @app.after_request
    def apply_security_headers(response):
        from flask import request, g

        req_id = getattr(g, "request_id", None)
        if req_id:
            response.headers["X-Request-ID"] = req_id

        # Ensure CORS headers are present on all responses (including error responses)
        origin = request.headers.get("Origin")
        if origin and is_allowed_cors_origin(origin):
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Accept, X-Requested-With, Origin, Idempotency-Key, X-Idempotency-Key, X-Request-ID"
            response.headers["Access-Control-Expose-Headers"] = "X-Request-ID"
            response.headers["Vary"] = "Origin"

        if request.method == "OPTIONS":
            return response

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["X-XSS-Protection"] = "0"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if app.config.get("FLASK_ENV") == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains; preload"

        # Add safe caching headers: cache public read-only catalog endpoints, never cache private customer data
        private_paths = (
            "/api/v1/orders", "/api/v1/cart", "/api/v1/wishlist", "/api/v1/profile",
            "/api/v1/addresses", "/api/v1/payments", "/api/v1/admin", "/api/v1/auth",
            "/api/v1/search-history", "/api/v1/shipments"
        )
        if any(request.path.startswith(p) for p in private_paths) or "Authorization" in request.headers:
            response.headers["Cache-Control"] = "private, no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"
        elif request.method == "GET" and response.status_code == 200:
            public_cache_paths = ("/api/v1/products", "/api/v1/categories", "/api/v1/content", "/api/v1/banners")
            if any(request.path.startswith(p) for p in public_cache_paths):
                response.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=300"

        # Apply Gzip payload compression for JSON responses if supported and payload >= 500 bytes
        accept_encoding = request.headers.get("Accept-Encoding", "").lower()
        if (
            "gzip" in accept_encoding
            and response.status_code == 200
            and "Content-Encoding" not in response.headers
            and response.mimetype in ("application/json", "text/html", "text/css", "application/javascript")
        ):
            data = response.get_data()
            if len(data) >= 500:
                import gzip
                compressed_data = gzip.compress(data, compresslevel=6)
                response.set_data(compressed_data)
                response.headers["Content-Encoding"] = "gzip"
                response.headers["Content-Length"] = str(len(compressed_data))
                existing_vary = response.headers.get("Vary", "")
                if "Accept-Encoding" not in existing_vary:
                    response.headers["Vary"] = f"{existing_vary}, Accept-Encoding".strip(", ")

        return response


    # Start keep-alive pinger in production (prevents Render free tier sleep)
    from app.keep_alive import start_keep_alive
    start_keep_alive(app)

    return app
