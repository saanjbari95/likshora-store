import re
from flask import jsonify, request, g
from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload
from app.api import api_v1
from app.auth.decorators import require_admin, get_authenticated_user_optional
from app.models import Product, Category, ProductImage, SearchHistory
from app.extensions import db
from app.errors import APIException


def slugify(text: str) -> str:
    """Generate a clean URL slug from text."""
    text = text.lower().strip()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[\s_-]+", "-", text)
    return text.strip("-")


def serialize_product(product: Product, include_details: bool = True) -> dict:
    """Serialize product model to JSON dictionary."""
    images = sorted(product.images, key=lambda img: (not img.is_primary, img.display_order))
    primary_image = images[0].image_url if images else None

    res = {
        "id": product.id,
        "name": product.name,
        "slug": product.slug,
        "description": product.description,
        "price": float(product.price),
        "selling_price": float(product.price),
        "compare_at_price": float(product.compare_at_price) if product.compare_at_price is not None else None,
        "list_price": float(product.compare_at_price) if product.compare_at_price is not None else None,
        "was": float(product.compare_at_price) if product.compare_at_price is not None else None,
        "sku": product.sku,
        "stock_quantity": product.stock_quantity,
        "stock": product.stock_quantity,
        "in_stock": product.stock_quantity > 0,
        "weight": float(product.weight) if getattr(product, "weight", None) is not None else 0.5,
        "tagline": getattr(product, "tagline", None),
        "tags": getattr(product, "tags", None),
        "is_active": product.is_active,
        "is_featured": product.is_featured,
        "is_trending": product.is_trending,
        "rating": float(product.rating) if getattr(product, "rating", None) is not None else 4.8,
        "primary_image_url": primary_image,
        "image": primary_image,
        "category": product.category.slug if product.category else None,
        "category_rel": {
            "id": product.category.id,
            "name": product.category.name,
            "slug": product.category.slug,
        } if product.category else None,
        "created_at": product.created_at.isoformat() if product.created_at else None,
        "updated_at": product.updated_at.isoformat() if product.updated_at else None,
        "version": int(getattr(product, "version", 1) or 1),
    }

    if include_details:
        res["images"] = [
            {
                "id": img.id,
                "image_url": img.image_url,
                "url": img.image_url,
                "alt_text": img.alt_text,
                "display_order": img.display_order,
                "is_primary": img.is_primary,
            }
            for img in images
        ]

    return res


_catalog_seeded = False


def seed_catalog_if_empty():
    """Ensure default categories exist and seed EXACTLY the 5 requested Kurti products."""
    global _catalog_seeded
    if _catalog_seeded:
        return

    if Category.query.first() is None:
        default_cats = [
            Category(name="Neer", slug="neer", description="Elegant handcrafted cotton kurtas cut for effortless daily grace.", image_url="assets/images/categories/NEER.jpeg", is_active=True),
            Category(name="Noor", slug="noor", description="Luminous, festive edit featuring intricate artisanal details.", image_url="assets/images/categories/NOOR.jpeg", is_active=True),
            Category(name="Preet", slug="preet", description="Charming silhouette sets designed for soft comfort and warmth.", image_url="assets/images/categories/PREET.jpeg", is_active=True),
            Category(name="Reet", slug="reet", description="Timeless traditional heritage kurtas with authentic embroidery.", image_url="assets/images/categories/REET.jpeg", is_active=True),
            Category(name="Vanya", slug="vanya", description="Modern co-ord ensembles crafted for breathable contemporary luxury.", image_url="assets/images/categories/VANYA.jpeg", is_active=True),
        ]
        for c in default_cats:
            db.session.add(c)
        db.session.commit()

    # SAFETY: Never delete or overwrite existing catalog products/images!
    # Seed defaults ONLY when the products table is completely empty.
    if Product.query.first() is None:
        cat_map = {c.slug: c.id for c in Category.query.all()}
        default_cat_id = cat_map.get("neer") or (list(cat_map.values())[0] if cat_map else None)

        products_data = [
            {
                "name": "Cream/White Paisley Tie-Up Kurti",
                "slug": "cream-white-paisley-tie-up-kurti",
                "sku": "CWPTK-01",
                "price": 899.00,
                "compare_at_price": 1299.00,
                "rating": 4.9,
                "stock_quantity": 50,
                "category_id": default_cat_id,
                "description": "Grace your wardrobe with this off-white paisley kurti featuring elegant side tie-up detailing. Crafted in breathable cotton, it blends timeless prints with a modern silhouette for an effortlessly sophisticated look.",
                "tagline": "Paisley Tie-Up Kurti",
                "tags": "Cream, White, Paisley, Tie-Up, Kurti, Cotton",
                "is_active": True,
                "is_featured": True,
                "is_trending": True,
                "images": [
                    "assets/images/products/cream-white-paisley-kurti-1.png",
                    "assets/images/products/cream-white-paisley-kurti-2.png",
                    "assets/images/products/cream-white-paisley-kurti-3.png",
                    "assets/images/products/cream-white-paisley-kurti-4.png",
                ],
            },
            {
                "name": "Brown Floral Printed Sleeveless Kurti",
                "slug": "brown-floral-printed-sleeveless-kurti",
                "sku": "BFPSK-01",
                "price": 899.00,
                "compare_at_price": 1299.00,
                "rating": 4.9,
                "stock_quantity": 50,
                "category_id": default_cat_id,
                "description": "cool and stylish brown floral sleeveless kurti. Featuring a modern square neckline and soft cotton fabric, it's a versatile piece made for sunny days, casual outings, and everyday comfort.",
                "tagline": "Floral Sleeveless Kurti",
                "tags": "Brown, Floral, Sleeveless, Kurti, Cotton",
                "is_active": True,
                "is_featured": True,
                "is_trending": True,
                "images": [
                    "assets/images/products/image1.1.PNG",
                    "assets/images/products/image1.2.PNG",
                    "assets/images/products/image1.3.PNG",
                ],
            },
            {
                "name": "Riva Sleeveless Kurti",
                "slug": "riva-sleeveless-kurti",
                "sku": "RSK-01",
                "price": 799.00,
                "compare_at_price": 999.00,
                "rating": 4.8,
                "stock_quantity": 50,
                "category_id": default_cat_id,
                "description": "Add a vibrant touch to your wardrobe with this orange floral sleeveless kurti. Crafted from soft cotton with a flattering fit, it's perfect for casual days, brunch dates, and effortless everyday style.",
                "tagline": "Riva Sleeveless Edit",
                "tags": "Riva, Orange, Floral, Sleeveless, Kurti, Cotton",
                "is_active": True,
                "is_featured": True,
                "is_trending": True,
                "images": [
                    "assets/images/products/image2.1.PNG",
                    "assets/images/products/image2.2.PNG",
                    "assets/images/products/image2.3.PNG",
                    "assets/images/products/image2.4.PNG",
                ],
            },
            {
                "name": "Meher Bell Sleeve Kurti",
                "slug": "meher-bell-sleeve-kurti",
                "sku": "MBSK-01",
                "price": 699.00,
                "compare_at_price": 899.00,
                "rating": 4.8,
                "stock_quantity": 50,
                "category_id": default_cat_id,
                "description": "Minimal, elegant, and endlessly versatile. This solid cream cotton kurti features a clean V-neck design and relaxed fit, making it a wardrobe essential for work, casual days, and everyday styling.",
                "tagline": "Meher Bell Sleeve Edit",
                "tags": "Meher, Cream, V-Neck, Bell Sleeve, Kurti, Cotton",
                "is_active": True,
                "is_featured": True,
                "is_trending": True,
                "images": [
                    "assets/images/products/image3.1.PNG",
                    "assets/images/products/image3.2.PNG",
                    "assets/images/products/image3.3.PNG",
                    "assets/images/products/image3.4.PNG",
                ],
            },
            {
                "name": "Maroon Paisley Printed Kurti",
                "slug": "maroon-paisley-printed-kurti",
                "sku": "MPPK-01",
                "price": 799.00,
                "compare_at_price": 999.00,
                "rating": 4.8,
                "stock_quantity": 50,
                "category_id": default_cat_id,
                "description": "Classic meets contemporary in this maroon paisley cotton kurti. Designed with a flattering square neckline and full sleeves, it's the perfect pick for effortless everyday elegance. Pair it with jeans or straight pants for a chic Indo-western look.",
                "tagline": "Maroon Paisley Kurti",
                "tags": "Maroon, Paisley, Printed, Kurti, Cotton",
                "is_active": True,
                "is_featured": True,
                "is_trending": True,
                "images": [
                    "assets/images/products/image4.1.PNG",
                    "assets/images/products/image4.2.PNG",
                    "assets/images/products/image4.3.PNG",
                ],
            },
        ]

        for pdata in products_data:
            img_list = pdata.pop("images")
            product = Product(**pdata)
            db.session.add(product)
            db.session.flush()

            for order_idx, img_url in enumerate(img_list):
                db.session.add(
                    ProductImage(
                        product_id=product.id,
                        image_url=img_url,
                        display_order=order_idx,
                        is_primary=(order_idx == 0),
                    )
                )

        db.session.commit()
    _catalog_seeded = True


@api_v1.route("/products", methods=["GET"])
def get_products():
    """Retrieve paginated, filtered, and sorted product catalog."""
    seed_catalog_if_empty()
    query = Product.query.options(joinedload(Product.category), selectinload(Product.images))

    include_inactive = request.args.get("include_inactive", "").lower() == "true"
    if include_inactive:
        opt_user = get_authenticated_user_optional()
        if not opt_user or opt_user.role != "admin":
            include_inactive = False
    if not include_inactive:
        query = query.filter(Product.is_active == True)  # noqa: E712

    # Filter by category
    category_param = request.args.get("category", "").strip()
    if category_param and category_param.lower() != "all":
        if category_param.isdigit():
            cat = db.session.get(Category, int(category_param))
        else:
            cat = Category.query.filter(
                (Category.slug == category_param) | (Category.name.ilike(category_param))
            ).first()
            if not cat and category_param.lower() in ("nur", "noor"):
                cat = Category.query.filter((Category.slug == "noor") | (Category.slug == "nur")).first()
            elif not cat and category_param.lower() in ("prit", "preet"):
                cat = Category.query.filter((Category.slug == "preet") | (Category.slug == "prit")).first()

        if not cat:
            raise APIException(f"Category '{category_param}' not found", status_code=404, code="CATEGORY_NOT_FOUND")
        query = query.filter(Product.category_id == cat.id)

    # Search filter (name, description, SKU) with length cap
    search_term = request.args.get("search", "").strip()[:120]
    if search_term:
        pattern = f"%{search_term}%"
        query = query.filter(
            or_(
                Product.name.ilike(pattern),
                Product.description.ilike(pattern),
                Product.sku.ilike(pattern),
            )
        )

    # Price range filter
    min_price_str = request.args.get("min_price")
    max_price_str = request.args.get("max_price")
    min_price = None
    max_price = None

    if min_price_str is not None and min_price_str.strip() != "":
        try:
            min_price = float(min_price_str)
            if min_price < 0:
                raise ValueError()
        except ValueError:
            raise APIException("min_price must be a non-negative number", status_code=400, code="INVALID_PRICE_FILTER")
        query = query.filter(Product.price >= min_price)

    if max_price_str is not None and max_price_str.strip() != "":
        try:
            max_price = float(max_price_str)
            if max_price < 0:
                raise ValueError()
        except ValueError:
            raise APIException("max_price must be a non-negative number", status_code=400, code="INVALID_PRICE_FILTER")
        query = query.filter(Product.price <= max_price)

    if min_price is not None and max_price is not None and min_price > max_price:
        raise APIException("min_price cannot be greater than max_price", status_code=400, code="INVALID_PRICE_RANGE")

    # Featured & Trending filters
    if request.args.get("featured", "").lower() == "true":
        query = query.filter(Product.is_featured == True)  # noqa: E712

    if request.args.get("trending", "").lower() == "true":
        query = query.filter(Product.is_trending == True)  # noqa: E712

    # Sorting
    sort_option = request.args.get("sort", "newest").lower().strip()
    if sort_option == "price_low_to_high":
        query = query.order_by(Product.price.asc())
    elif sort_option == "price_high_to_low":
        query = query.order_by(Product.price.desc())
    elif sort_option == "name_asc":
        query = query.order_by(Product.name.asc())
    elif sort_option == "name_desc":
        query = query.order_by(Product.name.desc())
    else:  # newest
        query = query.order_by(Product.created_at.desc())

    # Pagination
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 20))
        if page < 1 or per_page < 1:
            raise ValueError()
        per_page = min(per_page, 100)
    except ValueError:
        raise APIException("page and per_page must be positive integers", status_code=400, code="INVALID_PAGINATION")

    pagination = query.paginate(page=page, per_page=per_page, error_out=False)

    if search_term:
        user = get_authenticated_user_optional()
        if user:
            try:
                search_entry = SearchHistory(
                    user_id=user.id,
                    search_query=search_term,
                    results_count=pagination.total,
                )
                db.session.add(search_entry)
                db.session.commit()
            except Exception:
                db.session.rollback()

    return jsonify({
        "success": True,
        "data": [serialize_product(p, include_details=True) for p in pagination.items],
        "pagination": {
            "page": pagination.page,
            "per_page": pagination.per_page,
            "total": pagination.total,
            "total_pages": pagination.pages,
        }
    }), 200


@api_v1.route("/products/<product_identifier>", methods=["GET"])
def get_product_detail(product_identifier):
    """Retrieve detailed product information."""
    query = Product.query.options(joinedload(Product.category), selectinload(Product.images))

    if product_identifier.isdigit():
        product = query.filter(Product.id == int(product_identifier)).first()
    else:
        product = query.filter(Product.slug == product_identifier).first()

    if not product:
        raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    if not product.is_active:
        user = get_authenticated_user_optional()
        if not user or user.role != "admin":
            raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    return jsonify({
        "success": True,
        "data": serialize_product(product, include_details=True)
    }), 200


@api_v1.route("/products", methods=["POST"])
@require_admin
def create_product():
    """Create new product listing (Admin-only)."""
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    sku = (data.get("sku") or "").strip()

    if not name or not sku:
        raise APIException("Product name and SKU are required", status_code=400, code="VALIDATION_ERROR")

    try:
        price = float(data.get("price", -1))
        if price < 0:
            raise ValueError()
    except (ValueError, TypeError):
        raise APIException("Product price must be a non-negative number", status_code=400, code="INVALID_PRICE")

    cap_val = data.get("compare_at_price") if "compare_at_price" in data else data.get("was")
    compare_at_price = None
    if cap_val is not None and str(cap_val).strip() != "":
        try:
            compare_at_price = float(cap_val)
            if compare_at_price < 0:
                raise ValueError()
        except ValueError:
            raise APIException("compare_at_price must be a non-negative number", status_code=400, code="INVALID_PRICE")

    stock_val = data.get("stock_quantity") if "stock_quantity" in data else data.get("stock", 0)
    try:
        stock_quantity = int(stock_val)
        if stock_quantity < 0:
            raise ValueError()
    except (ValueError, TypeError):
        raise APIException("stock_quantity must be a non-negative integer", status_code=400, code="INVALID_STOCK")

    category_id = data.get("category_id")
    category_param = data.get("category")
    if not category_id and category_param:
        if isinstance(category_param, int) or (isinstance(category_param, str) and category_param.isdigit()):
            category_id = int(category_param)
        else:
            cat = Category.query.filter((Category.slug == category_param) | (Category.name == category_param)).first()
            if cat:
                category_id = cat.id

    if category_id:
        cat = db.session.get(Category, category_id)
        if not cat:
            raise APIException("Category not found", status_code=404, code="CATEGORY_NOT_FOUND")

    slug = (data.get("slug") or "").strip()
    if not slug:
        slug = slugify(name)

    if Product.query.filter_by(sku=sku).first():
        raise APIException("Product SKU already exists", status_code=409, code="SKU_EXISTS")
    if Product.query.filter_by(slug=slug).first():
        raise APIException("Product slug already exists", status_code=409, code="SLUG_EXISTS")

    weight_val = 0.500
    if data.get("weight") is not None and str(data.get("weight")).strip() != "":
        try:
            weight_val = float(data.get("weight"))
            if weight_val < 0:
                raise ValueError()
        except (ValueError, TypeError):
            raise APIException("weight must be a non-negative number", status_code=400, code="INVALID_WEIGHT")

    is_active = bool(data.get("is_active", True))
    if "status" in data:
        is_active = data["status"] != "Draft" and data["status"] != "Inactive"

    product = Product(
        name=name,
        slug=slug,
        sku=sku,
        price=price,
        compare_at_price=compare_at_price,
        stock_quantity=stock_quantity,
        weight=weight_val,
        category_id=category_id,
        description=data.get("description"),
        tagline=data.get("tagline"),
        tags=data.get("tags"),
        is_active=is_active,
        is_featured=bool(data.get("is_featured", False)),
        is_trending=bool(data.get("is_trending", False)),
    )
    db.session.add(product)
    db.session.flush()

    # Save images if provided in request
    images_list = data.get("images")
    image_url = data.get("image") or data.get("image_url")

    if images_list and isinstance(images_list, list):
        added_urls = set()
        order_idx = 0
        for img_item in images_list:
            url = img_item if isinstance(img_item, str) else (img_item.get("url") or img_item.get("image_url"))
            if url and isinstance(url, str) and url.strip():
                clean_url = url.strip()
                if clean_url not in added_urls:
                    added_urls.add(clean_url)
                    db.session.add(ProductImage(
                        product_id=product.id,
                        image_url=clean_url,
                        is_primary=(order_idx == 0),
                        display_order=order_idx,
                    ))
                    order_idx += 1
    elif image_url and str(image_url).strip():
        db.session.add(ProductImage(
            product_id=product.id,
            image_url=str(image_url).strip(),
            is_primary=True,
            display_order=0,
        ))

    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Product created successfully",
        "data": serialize_product(product, include_details=True)
    }), 201


@api_v1.route("/products/<int:product_id>", methods=["PUT"])
@require_admin
def update_product(product_id):
    """Update existing product details (Admin-only)."""
    product = db.session.get(Product, product_id)
    if not product:
        raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    data = request.get_json() or {}

    # Optimistic concurrency control: reject stale edits if caller supplies expected version
    expected_version = data.get("expected_version", data.get("version"))
    if expected_version is not None:
        try:
            exp_v = int(expected_version)
        except (ValueError, TypeError):
            raise APIException("version must be an integer", status_code=400, code="INVALID_VERSION")
        cur_v = int(getattr(product, "version", 1) or 1)
        if exp_v != cur_v:
            raise APIException(
                "This product was modified by another administrator. Please reload the latest version before saving.",
                status_code=409,
                code="VERSION_CONFLICT",
                payload={"current_version": cur_v},
            )

    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise APIException("Product name cannot be empty", status_code=400, code="VALIDATION_ERROR")
        product.name = name

    if "slug" in data:
        slug = slugify(data["slug"])
        if not slug:
            raise APIException("Product slug cannot be empty", status_code=400, code="VALIDATION_ERROR")
        existing = Product.query.filter(Product.slug == slug, Product.id != product_id).first()
        if existing:
            raise APIException("Product slug already exists", status_code=409, code="SLUG_EXISTS")
        product.slug = slug

    if "sku" in data:
        sku = (data["sku"] or "").strip()
        if not sku:
            raise APIException("Product SKU cannot be empty", status_code=400, code="VALIDATION_ERROR")
        existing = Product.query.filter(Product.sku == sku, Product.id != product_id).first()
        if existing:
            raise APIException("Product SKU already exists", status_code=409, code="SKU_EXISTS")
        product.sku = sku

    if "price" in data:
        try:
            price = float(data["price"])
            if price < 0:
                raise ValueError()
            product.price = price
        except (ValueError, TypeError):
            raise APIException("Product price must be a non-negative number", status_code=400, code="INVALID_PRICE")

    cap_val = data.get("compare_at_price") if "compare_at_price" in data else data.get("was")
    if cap_val is not None:
        if cap_val == "" or cap_val is None:
            product.compare_at_price = None
        else:
            try:
                cap = float(cap_val)
                if cap < 0:
                    raise ValueError()
                product.compare_at_price = cap
            except (ValueError, TypeError):
                raise APIException("compare_at_price must be a non-negative number", status_code=400, code="INVALID_PRICE")

    stock_val = data.get("stock_quantity") if "stock_quantity" in data else data.get("stock")
    if stock_val is not None:
        try:
            stock = int(stock_val)
            if stock < 0:
                raise ValueError()
            product.stock_quantity = stock
        except (ValueError, TypeError):
            raise APIException("stock_quantity must be a non-negative integer", status_code=400, code="INVALID_STOCK")

    if "category_id" in data or "category" in data:
        cid = data.get("category_id")
        category_param = data.get("category")
        if not cid and category_param:
            cat = Category.query.filter((Category.slug == category_param) | (Category.name == category_param)).first()
            if cat: cid = cat.id
        if cid is not None:
            cat = db.session.get(Category, cid)
            if not cat:
                raise APIException("Category not found", status_code=404, code="CATEGORY_NOT_FOUND")
            product.category_id = cid

    if "description" in data:
        product.description = data["description"]

    if "weight" in data and data["weight"] is not None and str(data["weight"]).strip() != "":
        try:
            weight_val = float(data["weight"])
            if weight_val < 0:
                raise ValueError()
            product.weight = weight_val
        except (ValueError, TypeError):
            raise APIException("weight must be a non-negative number", status_code=400, code="INVALID_WEIGHT")

    if "tagline" in data:
        product.tagline = data["tagline"]

    if "tags" in data:
        product.tags = data["tags"]

    if "is_active" in data:
        product.is_active = bool(data["is_active"])
    elif "status" in data:
        product.is_active = data["status"] != "Draft" and data["status"] != "Inactive"

    if "is_featured" in data:
        product.is_featured = bool(data["is_featured"])

    if "is_trending" in data:
        product.is_trending = bool(data["is_trending"])

    if "rating" in data and data["rating"] is not None:
        try:
            rating_val = float(data["rating"])
            if rating_val < 1.0 or rating_val > 5.0:
                raise ValueError()
            product.rating = rating_val
        except (ValueError, TypeError):
            raise APIException("rating must be a number between 1 and 5", status_code=400, code="INVALID_RATING")

    # Update images if passed
    images_list = data.get("images")
    image_url = data.get("image") or data.get("image_url")

    if images_list is not None and isinstance(images_list, list):
        ProductImage.query.filter_by(product_id=product_id).delete()
        added_urls = set()
        order_idx = 0
        for img_item in images_list:
            url = img_item if isinstance(img_item, str) else (img_item.get("url") or img_item.get("image_url"))
            if url and isinstance(url, str) and url.strip():
                clean_url = url.strip()
                if clean_url not in added_urls:
                    added_urls.add(clean_url)
                    db.session.add(ProductImage(
                        product_id=product_id,
                        image_url=clean_url,
                        is_primary=(order_idx == 0),
                        display_order=order_idx,
                    ))
                    order_idx += 1
    elif image_url and str(image_url).strip():
        clean_primary = str(image_url).strip()
        ProductImage.query.filter_by(product_id=product_id).update({"is_primary": False})
        primary_img = ProductImage.query.filter_by(product_id=product_id, image_url=clean_primary).first()
        if primary_img:
            primary_img.is_primary = True
        else:
            db.session.add(ProductImage(product_id=product_id, image_url=clean_primary, is_primary=True, display_order=0))

    product.version = int(getattr(product, "version", 1) or 1) + 1
    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Product updated successfully",
        "data": serialize_product(product, include_details=True)
    }), 200


@api_v1.route("/products/<int:product_id>", methods=["DELETE"])
@require_admin
def delete_product(product_id):
    """Soft-deactivate product (Admin-only)."""
    product = db.session.get(Product, product_id)
    if not product:
        raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    product.is_active = False
    db.session.commit()

    return jsonify({
        "success": True,
        "message": f"Product '{product.name}' has been deactivated successfully",
        "data": serialize_product(product, include_details=False)
    }), 200


@api_v1.route("/products/<int:product_id>/stock", methods=["PATCH"])
@require_admin
def update_product_stock(product_id):
    """Update inventory stock quantity (Admin-only)."""
    product = db.session.get(Product, product_id)
    if not product:
        raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    data = request.get_json() or {}
    expected_version = data.get("expected_version", data.get("version"))
    if expected_version is not None:
        try:
            exp_v = int(expected_version)
        except (ValueError, TypeError):
            raise APIException("version must be an integer", status_code=400, code="INVALID_VERSION")
        cur_v = int(getattr(product, "version", 1) or 1)
        if exp_v != cur_v:
            raise APIException(
                "Inventory was modified by another administrator. Please reload before updating stock.",
                status_code=409,
                code="VERSION_CONFLICT",
                payload={"current_version": cur_v},
            )

    stock_val = data.get("stock_quantity") if "stock_quantity" in data else data.get("stock")
    if stock_val is None:
        raise APIException("stock_quantity or stock is required", status_code=400, code="VALIDATION_ERROR")

    try:
        new_stock = int(stock_val)
        if new_stock < 0:
            raise ValueError()
    except (ValueError, TypeError):
        raise APIException("stock_quantity must be a non-negative integer", status_code=400, code="INVALID_STOCK")

    product.stock_quantity = new_stock
    product.version = int(getattr(product, "version", 1) or 1) + 1
    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Stock updated successfully",
        "data": {
            "product_id": product.id,
            "sku": product.sku,
            "stock_quantity": product.stock_quantity,
            "in_stock": product.stock_quantity > 0,
            "version": product.version,
        }
    }), 200


@api_v1.route("/products/inventory", methods=["GET"])
def get_products_inventory():
    """Retrieve real-time product inventory list (active products only)."""
    seed_catalog_if_empty()
    products = (
        Product.query.options(joinedload(Product.category), selectinload(Product.images))
        .filter(Product.is_active == True)
        .order_by(Product.id.asc())
        .all()
    )

    return jsonify({
        "success": True,
        "data": [serialize_product(p, include_details=True) for p in products]
    }), 200


@api_v1.route("/products/inventory", methods=["PUT", "PATCH"])
@require_admin
def batch_update_inventory():
    """Batch update product stock quantities (Admin-only)."""
    data = request.get_json() or {}
    updates = data.get("updates") if "updates" in data else data.get("items")

    if updates is None or not isinstance(updates, list):
        raise APIException("A list of stock updates is required", status_code=400, code="VALIDATION_ERROR")

    updated_items = []
    for item in updates:
        prod_id = item.get("id") if "id" in item else item.get("product_id")
        stock_val = item.get("stock_quantity") if "stock_quantity" in item else item.get("stock")

        if prod_id is None or stock_val is None:
            raise APIException("Each update must contain product id and stock quantity", status_code=400, code="VALIDATION_ERROR")

        try:
            new_stock = int(stock_val)
            if new_stock < 0:
                raise ValueError()
        except (ValueError, TypeError):
            raise APIException(f"Invalid stock_quantity '{stock_val}' for product {prod_id}", status_code=400, code="INVALID_STOCK")

        product = db.session.get(Product, int(prod_id))
        if not product or not product.is_active:
            raise APIException(f"Product {prod_id} not found or inactive", status_code=404, code="PRODUCT_NOT_FOUND")

        product.stock_quantity = new_stock
        updated_items.append(serialize_product(product, include_details=False))

    db.session.commit()

    return jsonify({
        "success": True,
        "message": f"Successfully updated stock for {len(updated_items)} product(s)",
        "data": updated_items
    }), 200



@api_v1.route("/products/<int:product_id>/images", methods=["POST"])
@require_admin
def add_product_image(product_id):
    """Add gallery image to product (Admin-only)."""
    product = db.session.get(Product, product_id)
    if not product:
        raise APIException("Product not found", status_code=404, code="PRODUCT_NOT_FOUND")

    data = request.get_json() or {}
    image_url = (data.get("image_url") or "").strip()
    if not image_url:
        raise APIException("image_url is required", status_code=400, code="VALIDATION_ERROR")

    is_primary = bool(data.get("is_primary", False))
    if is_primary:
        # Unset existing primary image flags for this product
        ProductImage.query.filter_by(product_id=product_id).update({"is_primary": False})

    try:
        display_order = int(data.get("display_order", 0))
    except (ValueError, TypeError):
        display_order = 0

    image = ProductImage(
        product_id=product_id,
        image_url=image_url,
        alt_text=data.get("alt_text"),
        display_order=display_order,
        is_primary=is_primary,
    )
    db.session.add(image)
    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Product image added successfully",
        "data": {
            "id": image.id,
            "product_id": image.product_id,
            "image_url": image.image_url,
            "alt_text": image.alt_text,
            "display_order": image.display_order,
            "is_primary": image.is_primary,
        }
    }), 201


@api_v1.route("/products/<int:product_id>/images/<int:image_id>", methods=["DELETE"])
@require_admin
def delete_product_image(product_id, image_id):
    """Delete gallery image from product (Admin-only)."""
    image = ProductImage.query.filter_by(id=image_id, product_id=product_id).first()
    if not image:
        raise APIException("Product image not found", status_code=404, code="IMAGE_NOT_FOUND")

    db.session.delete(image)
    db.session.commit()

    return jsonify({
        "success": True,
        "message": "Product image deleted successfully"
    }), 200
