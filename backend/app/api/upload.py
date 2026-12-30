import os
import uuid
import zipfile
import io
import requests
from werkzeug.utils import secure_filename
from flask import jsonify, request, current_app
from app.api import api_v1
from app.auth.decorators import require_admin
from app.errors import APIException

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
ALLOWED_MIME_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5MB Limit

ALLOWED_VIDEO_EXTENSIONS = {"mp4", "webm", "mov"}
ALLOWED_VIDEO_MIME_TYPES = {"video/mp4", "video/webm", "video/quicktime"}
MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024  # 50MB Limit

# Reusable ZIP safety guard constants (in case archive uploads are added later)
MAX_ZIP_SIZE_BYTES = 10 * 1024 * 1024          # 10MB compressed
MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50MB total extracted
MAX_ZIP_ENTRIES = 100
MAX_ZIP_COMPRESSION_RATIO = 100

_BLOCKED_MAGIC_PREFIXES = (
    b"MZ",            # Windows PE executable
    b"\x7fELF",       # Linux ELF binary
    b"#!",            # Shell script
    b"<?php",         # PHP script
    b"<script",       # HTML/JS script
    b"<svg",          # SVG (XSS vector)
    b"<!DOCTYPE",     # HTML document
)


def _has_blocked_signature(header: bytes) -> bool:
    stripped = header.lstrip()
    lower = stripped.lower()
    for sig in _BLOCKED_MAGIC_PREFIXES:
        if sig.startswith(b"<") or sig.startswith(b"<?"):
            if lower.startswith(sig):
                return True
        elif header.startswith(sig):
            return True
    return False


def verify_image_signature(ext: str, header: bytes) -> bool:
    """Verify actual binary magic bytes match the declared image extension."""
    if not header or _has_blocked_signature(header):
        return False
    if ext == "png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in ("jpg", "jpeg"):
        return header.startswith(b"\xff\xd8\xff")
    if ext == "gif":
        return header.startswith((b"GIF87a", b"GIF89a"))
    if ext == "webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    return False


def verify_video_signature(ext: str, header: bytes) -> bool:
    """Verify actual binary container signature matches MP4, WEBM, or MOV."""
    if not header or _has_blocked_signature(header):
        return False
    if ext in ("mp4", "mov"):
        return len(header) >= 12 and header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide")
    if ext == "webm":
        return header.startswith(b"\x1a\x45\xdf\xa3")
    return False


def validate_zip_archive(raw_bytes: bytes) -> list[str]:
    """Validate a ZIP archive safely without extracting to disk (ZIP-bomb & traversal protection)."""
    if len(raw_bytes) > MAX_ZIP_SIZE_BYTES:
        raise APIException("ZIP archive exceeds 10MB limit", status_code=400, code="FILE_TOO_LARGE")
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                raise APIException("ZIP archive contains too many entries", status_code=400, code="ZIP_TOO_MANY_ENTRIES")
            total_uncompressed = 0
            names = []
            for info in infos:
                norm = info.filename.replace("\\", "/")
                if norm.startswith("/") or ".." in norm.split("/"):
                    raise APIException("ZIP archive contains unsafe path traversal entries", status_code=400, code="UNSAFE_ZIP_PATH")
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                    raise APIException("ZIP archive extracted size exceeds safe limit", status_code=400, code="ZIP_BOMB_DETECTED")
                if info.compress_size > 0 and (info.file_size / info.compress_size) > MAX_ZIP_COMPRESSION_RATIO:
                    raise APIException("ZIP archive compression ratio exceeds safe limit", status_code=400, code="ZIP_BOMB_DETECTED")
                names.append(info.filename)
            return names
    except zipfile.BadZipFile:
        raise APIException("Invalid or corrupted ZIP archive", status_code=400, code="INVALID_ZIP")


def is_allowed_video_file(filename: str, mimetype: str) -> bool:
    if "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        return False
    return not mimetype or mimetype.lower() in ALLOWED_VIDEO_MIME_TYPES


def is_allowed_file(filename: str, mimetype: str) -> bool:
    if "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return False
    return not mimetype or mimetype.lower() in ALLOWED_MIME_TYPES


ALLOWED_STORAGE_FOLDERS = {"products", "categories", "banners", "website-content", "videos"}


def resolve_storage_folder(raw_folder: str | None, default: str = "products") -> str:
    candidate = (raw_folder or default).strip().lower()
    return candidate if candidate in ALLOWED_STORAGE_FOLDERS else default


def is_storage_url_referenced(target_url: str) -> bool:
    """Check whether a Supabase Storage URL/path is still referenced by any live table."""
    if not target_url:
        return False
    from app.models import ProductImage, Category, Banner, RotatingModel, SiteContent
    like_pat = f"%{target_url}%"
    if ProductImage.query.filter(ProductImage.image_url.ilike(like_pat)).first():
        return True
    if Category.query.filter(Category.image_url.ilike(like_pat)).first():
        return True
    if Banner.query.filter(Banner.image_url.ilike(like_pat)).first():
        return True
    if RotatingModel.query.filter(RotatingModel.image_url.ilike(like_pat)).first():
        return True
    if SiteContent.query.filter(SiteContent.value.ilike(like_pat)).first():
        return True
    return False


@api_v1.route("/admin/upload", methods=["POST"])
@require_admin
def upload_file():
    """Secure image upload endpoint (Admin-only).
    Validates file extension, MIME type, file size, folder prefix, and filename safety.
    Uploads to Supabase Storage if configured; otherwise saves to local static uploads directory.
    """
    if "file" not in request.files:
        raise APIException("No file provided in request", status_code=400, code="VALIDATION_ERROR")

    file = request.files["file"]
    if not file or file.filename == "":
        raise APIException("Empty filename", status_code=400, code="VALIDATION_ERROR")

    filename = secure_filename(file.filename)
    mimetype = file.mimetype or ""
    folder = resolve_storage_folder(request.form.get("folder"), default="products")

    if not is_allowed_file(filename, mimetype):
        raise APIException(
            "Invalid file type. Only JPG, PNG, WEBP, and GIF images are allowed.",
            status_code=400,
            code="INVALID_FILE_TYPE",
        )

    # Validate file size
    file.seek(0, os.SEEK_END)
    file_length = file.tell()
    file.seek(0)
    if file_length > MAX_FILE_SIZE_BYTES:
        raise APIException(
            "File size exceeds 5MB limit",
            status_code=400,
            code="FILE_TOO_LARGE",
        )

    ext = filename.rsplit(".", 1)[1].lower()
    header = file.read(64)
    file.seek(0)
    if not verify_image_signature(ext, header):
        raise APIException(
            "Uploaded file content does not match a valid image signature.",
            status_code=400,
            code="INVALID_FILE_SIGNATURE",
        )

    unique_filename = f"{uuid.uuid4().hex}.{ext}"
    object_path = f"{folder}/{unique_filename}" if folder != "products" else unique_filename

    supabase_url = current_app.config.get("SUPABASE_URL")
    supabase_key = current_app.config.get("SUPABASE_SERVICE_ROLE_KEY") or current_app.config.get("SUPABASE_ANON_KEY")
    bucket_name = os.environ.get("SUPABASE_STORAGE_BUCKET", "products").strip() or "products"

    # Attempt Supabase Storage Upload if credentials present
    if supabase_url and supabase_key:
        storage_endpoint = f"{supabase_url.rstrip('/')}/storage/v1/object/{bucket_name}/{object_path}"
        headers = {
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": mimetype,
            "x-upsert": "false",
        }
        try:
            file_data = file.read()
            res = requests.post(storage_endpoint, data=file_data, headers=headers, timeout=15)
            if res.status_code < 300:
                public_url = f"{supabase_url.rstrip('/')}/storage/v1/object/public/{bucket_name}/{object_path}"
                return jsonify({
                    "success": True,
                    "message": "Image uploaded successfully to Supabase Storage",
                    "data": {
                        "url": public_url,
                        "path": object_path,
                        "bucket": bucket_name,
                        "filename": unique_filename,
                        "storage": "supabase",
                    }
                }), 201
            current_app.logger.warning(f"Supabase Storage upload returned HTTP {res.status_code}: {res.text[:200]}")
        except Exception as exc:
            current_app.logger.warning(f"Supabase Storage upload failed, falling back to local storage: {exc}")

    # Local file storage fallback
    root_dir = os.path.abspath(os.path.join(current_app.root_path, "..", ".."))
    uploads_dir = os.path.join(root_dir, "frontend", "assets", "images", "uploads")
    os.makedirs(uploads_dir, exist_ok=True)

    target_path = os.path.join(uploads_dir, unique_filename)
    file.seek(0)
    file.save(target_path)

    relative_url = f"assets/images/uploads/{unique_filename}"
    return jsonify({
        "success": True,
        "message": "Image uploaded successfully to local storage",
        "data": {
            "url": relative_url,
            "path": relative_url,
            "bucket": "local",
            "filename": unique_filename,
            "storage": "local",
        }
    }), 201


@api_v1.route("/admin/upload", methods=["DELETE"])
@require_admin
def delete_uploaded_file():
    """Safely delete an unreferenced file from Supabase Storage (Admin-only)."""
    data = request.get_json() or {}
    raw_url = (data.get("url") or "").strip()
    raw_path = (data.get("path") or "").strip().lstrip("/")
    if not raw_url and not raw_path:
        raise APIException("url or path is required", status_code=400, code="VALIDATION_ERROR")

    lookup = raw_path or raw_url
    if is_storage_url_referenced(lookup):
        raise APIException(
            "File is still referenced by active catalog or website content and was not deleted.",
            status_code=409,
            code="FILE_IN_USE",
        )

    supabase_url = current_app.config.get("SUPABASE_URL")
    supabase_key = current_app.config.get("SUPABASE_SERVICE_ROLE_KEY") or current_app.config.get("SUPABASE_ANON_KEY")
    bucket_name = (data.get("bucket") or os.environ.get("SUPABASE_STORAGE_BUCKET", "products")).strip()

    object_path = raw_path
    if not object_path and f"/object/public/{bucket_name}/" in raw_url:
        object_path = raw_url.split(f"/object/public/{bucket_name}/", 1)[1].split("?", 1)[0]

    if not object_path or ".." in object_path:
        raise APIException("Invalid storage object path", status_code=400, code="INVALID_PATH")

    if supabase_url and supabase_key:
        del_endpoint = f"{supabase_url.rstrip('/')}/storage/v1/object/{bucket_name}"
        headers = {
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": "application/json",
        }
        try:
            res = requests.delete(del_endpoint, json={"prefixes": [object_path]}, headers=headers, timeout=15)
            if res.status_code < 300:
                return jsonify({"success": True, "message": "Storage file deleted safely."}), 200
            raise APIException(f"Storage delete failed (HTTP {res.status_code})", status_code=502, code="STORAGE_DELETE_ERROR")
        except APIException:
            raise
        except Exception as exc:
            current_app.logger.error(f"Storage delete exception: {type(exc).__name__}")
            raise APIException("Storage delete failed. Please try again.", status_code=502, code="STORAGE_DELETE_ERROR")

    return jsonify({"success": False, "message": "Supabase Storage is not configured."}), 503


@api_v1.route("/admin/upload-video", methods=["POST"])
@require_admin
def upload_video():
    """Secure video upload endpoint (Admin-only).
    Validates extension (MP4, WEBM, MOV), MIME type, and file size (up to 50MB).
    Uploads to Supabase Storage if configured; otherwise saves to frontend/assets/videos/uploads/.
    """
    if "file" not in request.files:
        raise APIException("No video file provided in request", status_code=400, code="VALIDATION_ERROR")

    file = request.files["file"]
    if not file or file.filename == "":
        raise APIException("Empty video filename", status_code=400, code="VALIDATION_ERROR")

    filename = secure_filename(file.filename)
    mimetype = file.mimetype or "video/mp4"

    if not is_allowed_video_file(filename, mimetype):
        raise APIException(
            "Invalid video format. Only MP4, WEBM, and MOV videos are allowed.",
            status_code=400,
            code="INVALID_FILE_TYPE",
        )

    file.seek(0, os.SEEK_END)
    file_length = file.tell()
    file.seek(0)
    if file_length > MAX_VIDEO_SIZE_BYTES:
        raise APIException(
            "Video file size exceeds the 50MB limit",
            status_code=400,
            code="FILE_TOO_LARGE",
        )

    ext = filename.rsplit(".", 1)[1].lower()
    header = file.read(64)
    file.seek(0)
    if not verify_video_signature(ext, header):
        raise APIException(
            "Uploaded file content does not match a valid video signature.",
            status_code=400,
            code="INVALID_FILE_SIGNATURE",
        )

    unique_filename = f"vid_{uuid.uuid4().hex}.{ext}"
    object_path = f"videos/{unique_filename}"

    supabase_url = current_app.config.get("SUPABASE_URL")
    supabase_key = current_app.config.get("SUPABASE_SERVICE_ROLE_KEY") or current_app.config.get("SUPABASE_ANON_KEY")

    if supabase_url and supabase_key:
        bucket_name = os.environ.get("SUPABASE_STORAGE_BUCKET", "products").strip() or "products"
        storage_endpoint = f"{supabase_url.rstrip('/')}/storage/v1/object/{bucket_name}/{object_path}"
        headers = {
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": mimetype,
            "x-upsert": "false",
        }
        try:
            file_data = file.read()
            res = requests.post(storage_endpoint, data=file_data, headers=headers, timeout=60)
            if res.status_code < 300:
                public_url = f"{supabase_url.rstrip('/')}/storage/v1/object/public/{bucket_name}/{object_path}"
                return jsonify({
                    "success": True,
                    "message": "Video uploaded successfully to Supabase Storage",
                    "data": {
                        "url": public_url,
                        "path": object_path,
                        "bucket": bucket_name,
                        "filename": unique_filename,
                        "storage": "supabase",
                    }
                }), 201
        except Exception as exc:
            current_app.logger.warning(f"Supabase video upload failed, falling back to local storage: {exc}")

    root_dir = os.path.abspath(os.path.join(current_app.root_path, "..", ".."))
    uploads_dir = os.path.join(root_dir, "frontend", "assets", "videos", "uploads")
    os.makedirs(uploads_dir, exist_ok=True)

    target_path = os.path.join(uploads_dir, unique_filename)
    file.seek(0)
    file.save(target_path)

    relative_url = f"assets/videos/uploads/{unique_filename}"
    return jsonify({
        "success": True,
        "message": "Video uploaded successfully to local storage",
        "data": {
            "url": relative_url,
            "filename": unique_filename,
            "storage": "local",
        }
    }), 201
