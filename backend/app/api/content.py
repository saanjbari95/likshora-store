import json
from flask import jsonify, request
from app.api import api_v1
from app.auth.decorators import require_admin
from app.auth.utils import validate_safe_url
from app.models import Banner, RotatingModel, SiteContent
from app.extensions import db
from app.errors import APIException

DEFAULT_SITE_CONTENT = {
    "heroTitle": "Kurtas, coloured for everyday wear.",
    "heroSubtitle": "Handcrafted cotton kurtas, tunic sets, and breezy co-ords designed for effortless modern lifestyle.",
    "heroTagline": "Where elegance meets effortless style.",
    "heroImage": "assets/images/hero-slide-1.jpg",
    "heroCtaText": "Explore Collection",
    "announcementText": "Low shipping charges, delivered across Mumbai",
    "announcementActive": True,
    "categoriesEyebrow": "Explore Collections",
    "categoriesTitle": "Curated Categories",
    "categoryItems": [],
    "bestCollectionEyebrow": "Handpicked Selection",
    "bestCollectionTitle": "OUR BEST COLLECTION",
    "bestCollectionProductIds": [],
    "videoUrl": "assets/videos/vc.mp4",
    "videoTitle": "The Craft & Silhouette Edit",
    "videoEyebrow": "Behind The Scenes",
    "newArrivalsEyebrow": "New Arrivals",
    "newArrivalsTitle": "This week's kurta edit",
    "weekKurtaProductIds": [],
    "banner1": {
        "title": "Festive Kurta Edit",
        "eyebrow": "Handcrafted Selection",
        "description": "Discover handcrafted cotton kurtas with authentic embroidery and rich artisanal tones.",
        "image": "assets/images/products/model-photo-1.jpg",
        "ctaText": "Explore Edit",
        "ctaLink": "pages/customer/products.html?category=festive",
        "isActive": True
    },
    "banner2": {
        "title": "The Craft & Silhouette Edit",
        "eyebrow": "Behind The Scenes",
        "description": "Designed for effortless movement, breathable elegance, and everyday modern luxury.",
        "image": "assets/images/products/model-photo-6.jpg",
        "ctaText": "Shop Collection",
        "ctaLink": "#shop",
        "isActive": True
    },
    "contactEmail": "care@LIKSHORA.com",
    "contactPhone": "+91 8446664361",
    "studioAddress": "Flat No. 401/402, Building No. 7B, Sector-2, Roop Rajat Park, Maan, Boisar (East) – 401501",
    "contactHours": "Monday to Saturday, 10:00 AM – 7:00 PM IST",
    "socialInstagram": "https://www.instagram.com/likshora?igsi=MXdmY21hYXExOWZncg==",
    "socialFacebook": "",
    "socialWhatsapp": "https://wa.me/918446664361",
    "footerBrandBio": "Kurtas, coloured for everyday wear.",
    "copyrightText": "© 2026 Likshora. All rights reserved.",
}

DEFAULT_HERO_SLIDES = [
    {"title": "Welcome to Likshora", "caption": "Where elegance meets effortless style.", "image_url": "assets/images/hero-slide-1.jpg", "cta_text": "Shop the edit", "cta_link": "#shop", "display_order": 0},
    {"title": "Elegance, Made for You", "caption": "Timeless styles designed to make every moment beautiful.", "image_url": "assets/images/hero-slide-2.jpg", "cta_text": "Shop the edit", "cta_link": "#shop", "display_order": 1},
    {"title": "Where Tradition Meets Trend", "caption": "Contemporary fashion inspired by timeless Indian elegance.", "image_url": "assets/images/hero-slide-3.jpg", "cta_text": "Shop the edit", "cta_link": "#shop", "display_order": 2},
    {"title": "Timeless Looks, Modern You", "caption": "Classic charm with a modern touch.", "image_url": "assets/images/hero-slide-4.jpg", "cta_text": "Shop the edit", "cta_link": "#shop", "display_order": 3},
    {"title": "Everyday, But Effortless", "caption": "Comfortable styles made for your everyday moments.", "image_url": "assets/images/hero-slide-5.jpg", "cta_text": "Shop the edit", "cta_link": "#shop", "display_order": 4},
]

DEFAULT_ROTATING_MODELS = [
    {"name": "Model Photo 1", "image_url": "assets/images/infinite/loop-1.jpg", "display_order": 0},
    {"name": "Model Photo 2", "image_url": "assets/images/infinite/loop-2.jpg", "display_order": 1},
    {"name": "Model Photo 3", "image_url": "assets/images/infinite/loop-3.jpg", "display_order": 2},
    {"name": "Model Photo 4", "image_url": "assets/images/infinite/loop-4.jpg", "display_order": 3},
    {"name": "Model Photo 5", "image_url": "assets/images/infinite/loop-5.jpg", "display_order": 4},
]


_content_seeded = False


def seed_default_content_if_empty():
    """Ensure default site content, banners, and rotating models exist in DB."""
    global _content_seeded
    if _content_seeded:
        return

    existing_keys = {sc.key for sc in SiteContent.query.all()}
    for key, val in DEFAULT_SITE_CONTENT.items():
        if key not in existing_keys:
            str_val = json.dumps(val) if isinstance(val, (dict, list, bool)) else str(val)
            db.session.add(SiteContent(key=key, value=str_val))

    if Banner.query.first() is None:
        for slide in DEFAULT_HERO_SLIDES:
            db.session.add(Banner(
                title=slide.get("title"),
                subtitle=slide.get("caption"),
                tagline="Hero Banner",
                image_url=slide["image_url"],
                cta_text=slide.get("cta_text"),
                cta_link=slide.get("cta_link"),
                display_order=slide["display_order"],
                is_active=True,
            ))

    if RotatingModel.query.first() is None:
        for mod in DEFAULT_ROTATING_MODELS:
            db.session.add(RotatingModel(
                name=mod["name"],
                image_url=mod["image_url"],
                display_order=mod["display_order"],
                is_active=True,
            ))
    else:
        existing_models = RotatingModel.query.all()
        for mod in existing_models:
            if "MODEL MARQUEE" in mod.image_url:
                mod.image_url = mod.image_url.replace("MODEL MARQUEE", "infinite")

    db.session.commit()
    _content_seeded = True


@api_v1.route("/content", methods=["GET"])
def get_site_content():
    """Retrieve full dynamic site content, banners, and rotating models."""
    seed_default_content_if_empty()

    contents = {sc.key: sc.value for sc in SiteContent.query.all()}
    res = {}
    for key, default_val in DEFAULT_SITE_CONTENT.items():
        val = contents.get(key)
        if val is None:
            res[key] = default_val
        elif key == "announcementActive":
            res[key] = val.lower() == "true" if isinstance(val, str) else bool(val)
        else:
            try:
                res[key] = json.loads(val)
            except (json.JSONDecodeError, TypeError):
                res[key] = val

    banners = Banner.query.filter_by(is_active=True).order_by(Banner.display_order.asc(), Banner.id.asc()).all()
    res["heroSlides"] = [
        {
            "id": b.id,
            "title": b.title or "",
            "caption": b.subtitle or b.title or "",
            "subtitle": b.subtitle or "",
            "image": b.image_url,
            "ctaText": b.cta_text or "",
            "ctaLink": b.cta_link or "",
            "displayOrder": b.display_order,
        }
        for b in banners
    ]

    models = RotatingModel.query.filter_by(is_active=True).order_by(RotatingModel.display_order.asc(), RotatingModel.id.asc()).all()
    res["rotatingModels"] = [
        {
            "id": m.id,
            "name": m.name,
            "title": m.title or "",
            "tagline": m.tagline or "",
            "description": m.description or "",
            "image": m.image_url,
            "linkUrl": m.link_url or "",
            "displayOrder": m.display_order,
        }
        for m in models
    ]

    return jsonify({
        "success": True,
        "data": res
    }), 200


@api_v1.route("/admin/content", methods=["PUT"])
@require_admin
def update_site_content():
    """Update dynamic site content, banners, and rotating models (Admin-only)."""
    data = request.get_json() or {}

    url_keys = {"heroImage", "videoUrl", "socialInstagram", "socialFacebook", "socialWhatsapp"}
    # Update Key-Value SiteContent entries
    for key in DEFAULT_SITE_CONTENT.keys():
        if key in data:
            val = data[key]
            if key in url_keys and isinstance(val, str) and val.strip():
                val = validate_safe_url(val, key)
            str_val = json.dumps(val) if isinstance(val, (dict, list, bool)) else str(val)
            if len(str_val) > 50000:
                raise APIException(f"Content field '{key}' exceeds maximum size", status_code=400, code="VALIDATION_ERROR")
            item = SiteContent.query.filter_by(key=key).first()
            if item:
                item.value = str_val
                item.version = int(getattr(item, "version", 1) or 1) + 1
            else:
                db.session.add(SiteContent(key=key, value=str_val, version=1))

    # Sync hero slides if provided in payload
    if "heroSlides" in data and isinstance(data["heroSlides"], list):
        Banner.query.delete()
        for idx, slide in enumerate(data["heroSlides"][:30]):
            img_url = validate_safe_url(slide.get("image") or slide.get("image_url") or "", "banner image")
            cta_link = validate_safe_url(slide.get("ctaLink") or slide.get("cta_link") or "", "banner ctaLink")
            order_val = int(slide.get("displayOrder", slide.get("display_order", idx)))
            if img_url:
                db.session.add(Banner(
                    title=str(slide.get("title") or f"Slide {idx + 1}")[:255],
                    subtitle=str(slide.get("caption") or slide.get("subtitle") or slide.get("description") or "")[:500] or None,
                    image_url=img_url,
                    cta_text=str(slide.get("ctaText") or slide.get("cta_text") or "")[:100] or None,
                    cta_link=cta_link or None,
                    display_order=order_val,
                    is_active=True,
                ))

    # Sync rotating model slider if provided in payload
    if "rotatingModels" in data and isinstance(data["rotatingModels"], list):
        RotatingModel.query.delete()
        for idx, mod in enumerate(data["rotatingModels"][:50]):
            img_url = validate_safe_url(mod.get("image") or mod.get("image_url") or "", "rotating model image")
            link_url = validate_safe_url(mod.get("linkUrl") or mod.get("link_url") or "", "rotating model link")
            order_val = int(mod.get("displayOrder", mod.get("display_order", idx)))
            if img_url:
                db.session.add(RotatingModel(
                    name=str(mod.get("name") or f"Model {idx + 1}")[:200],
                    title=str(mod.get("title") or "")[:255] or None,
                    tagline=str(mod.get("tagline") or "")[:255] or None,
                    description=str(mod.get("description") or "")[:2000] or None,
                    image_url=img_url,
                    link_url=link_url or None,
                    display_order=order_val,
                    is_active=True,
                ))

    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Website content configuration updated successfully"
    }), 200


@api_v1.route("/banners", methods=["GET"])
def get_banners():
    """Retrieve active promotional banners."""
    banners = Banner.query.filter_by(is_active=True).order_by(Banner.display_order.asc()).all()
    return jsonify({
        "success": True,
        "data": [
            {
                "id": b.id,
                "title": b.title,
                "subtitle": b.subtitle,
                "tagline": b.tagline,
                "image_url": b.image_url,
                "cta_text": b.cta_text,
                "cta_link": b.cta_link,
                "display_order": b.display_order,
                "is_active": b.is_active,
            }
            for b in banners
        ]
    }), 200


@api_v1.route("/banners", methods=["POST"])
@require_admin
def create_banner():
    """Create new banner slide (Admin-only)."""
    data = request.get_json() or {}
    image_url = (data.get("image_url") or data.get("image") or "").strip()
    if not image_url:
        raise APIException("image_url is required", status_code=400, code="VALIDATION_ERROR")

    banner = Banner(
        title=data.get("title"),
        subtitle=data.get("subtitle") or data.get("caption"),
        tagline=data.get("tagline"),
        image_url=image_url,
        cta_text=data.get("cta_text") or data.get("ctaText"),
        cta_link=data.get("cta_link") or data.get("ctaLink"),
        display_order=int(data.get("display_order", 0)),
        is_active=bool(data.get("is_active", True)),
    )
    db.session.add(banner)
    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Banner created successfully",
        "data": {"id": banner.id, "image_url": banner.image_url}
    }), 201


@api_v1.route("/banners/<int:banner_id>", methods=["PUT"])
@require_admin
def update_banner(banner_id):
    """Update existing banner (Admin-only)."""
    banner = db.session.get(Banner, banner_id)
    if not banner:
        raise APIException("Banner not found", status_code=404, code="BANNER_NOT_FOUND")

    data = request.get_json() or {}
    expected_version = data.get("expected_version", data.get("version"))
    if expected_version is not None:
        try:
            exp_v = int(expected_version)
        except (ValueError, TypeError):
            raise APIException("version must be an integer", status_code=400, code="INVALID_VERSION")
        cur_v = int(getattr(banner, "version", 1) or 1)
        if exp_v != cur_v:
            raise APIException(
                "This banner was modified by another administrator. Please reload before saving.",
                status_code=409,
                code="VERSION_CONFLICT",
                payload={"current_version": cur_v},
            )
    if "title" in data: banner.title = str(data["title"])[:255] if data["title"] is not None else None
    if "subtitle" in data: banner.subtitle = str(data["subtitle"])[:500] if data["subtitle"] is not None else None
    if "tagline" in data: banner.tagline = str(data["tagline"])[:255] if data["tagline"] is not None else None
    if "image_url" in data: banner.image_url = validate_safe_url(data["image_url"], "image_url")
    if "cta_text" in data: banner.cta_text = str(data["cta_text"])[:100] if data["cta_text"] is not None else None
    if "cta_link" in data: banner.cta_link = validate_safe_url(data["cta_link"], "cta_link")
    if "display_order" in data: banner.display_order = int(data["display_order"])
    if "is_active" in data: banner.is_active = bool(data["is_active"])
    banner.version = int(getattr(banner, "version", 1) or 1) + 1

    db.session.commit()
    return jsonify({"success": True, "message": "Banner updated successfully", "data": {"id": banner.id, "version": banner.version}}), 200


@api_v1.route("/banners/<int:banner_id>", methods=["DELETE"])
@require_admin
def delete_banner(banner_id):
    """Delete banner (Admin-only)."""
    banner = db.session.get(Banner, banner_id)
    if not banner:
        raise APIException("Banner not found", status_code=404, code="BANNER_NOT_FOUND")

    db.session.delete(banner)
    db.session.commit()
    return jsonify({"success": True, "message": "Banner deleted successfully"}), 200
