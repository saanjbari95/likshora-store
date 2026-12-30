from flask import jsonify, current_app, g
from werkzeug.exceptions import HTTPException


def _with_request_id(payload: dict) -> dict:
    req_id = getattr(g, "request_id", None)
    if req_id:
        payload["request_id"] = req_id
    return payload


class APIException(Exception):
    """Custom base exception class for operational API errors."""

    def __init__(self, message: str, status_code: int = 400, code: str = "BAD_REQUEST", payload: dict | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.payload = payload

    def __str__(self):
        return self.message

    def to_dict(self):
        rv = {
            "success": False,
            "error": {
                "code": self.code,
                "message": self.message,
            }
        }
        if self.payload:
            rv["error"]["details"] = self.payload
        return _with_request_id(rv)


def register_error_handlers(app):
    """Register centralized JSON error handlers on the Flask app instance."""

    @app.errorhandler(APIException)
    def handle_api_exception(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(400)
    def handle_bad_request(error):
        message = getattr(error, "description", "Bad request")
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": "BAD_REQUEST",
                "message": message
            }
        })), 400

    @app.errorhandler(404)
    def handle_not_found(error):
        message = getattr(error, "description", "The requested resource was not found")
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": "NOT_FOUND",
                "message": message
            }
        })), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(error):
        message = getattr(error, "description", "Method not allowed for the requested endpoint")
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": "METHOD_NOT_ALLOWED",
                "message": message
            }
        })), 405

    @app.errorhandler(413)
    def handle_payload_too_large(error):
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": "PAYLOAD_TOO_LARGE",
                "message": "The uploaded file or request exceeds the maximum allowed size."
            }
        })), 413

    @app.errorhandler(HTTPException)
    def handle_http_exception(error):
        code_str = error.name.upper().replace(" ", "_") if error.name else "HTTP_ERROR"
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": code_str,
                "message": error.description or "An HTTP error occurred"
            }
        })), error.code

    @app.errorhandler(Exception)
    def handle_generic_exception(error):
        # Log unhandled error internally with correlation ID without exposing stack trace to client
        req_id = getattr(g, "request_id", "unknown")
        current_app.logger.error(f"[req:{req_id}] Unhandled Exception: {type(error).__name__}", exc_info=True)
        return jsonify(_with_request_id({
            "success": False,
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An internal server error occurred. Reference ID: " + str(req_id)
            }
        })), 500
