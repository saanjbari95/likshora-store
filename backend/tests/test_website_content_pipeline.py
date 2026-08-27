import json
import pytest
from app import create_app
from app.extensions import db
from app.models import SiteContent, Banner, RotatingModel

@pytest.fixture
def client():
    app = create_app('testing')
    with app.test_client() as client:
        with app.app_context():
            db.create_all()
            yield client

def test_website_content_complete_pipeline(client):
    # 1. GET /api/v1/content
    res = client.get('/api/v1/content')
    assert res.status_code == 200
    data = res.get_json()['data']
    assert 'heroSlides' in data
    assert 'banner1' in data
    assert 'banner2' in data
    assert 'rotatingModels' in data

    # 2. Update content as admin using dev-admin-token
    headers = {"Authorization": "Bearer dev-admin-token-admin@likshora.com"}

    update_payload = {
        "heroTitle": "Explore Our New Festive Collection 2026",
        "heroSubtitle": "Handcrafted with passion for everyday elegance.",
        "heroCtaText": "Shop Festive Now",
        "announcementText": "Free express delivery on all orders above Rs. 999",
        "announcementActive": True,
        "categoriesEyebrow": "Exclusive Styles",
        "categoriesTitle": "Explore Designer Categories",
        "bestCollectionEyebrow": "Top Rated",
        "bestCollectionTitle": "Curated Best Sellers",
        "newArrivalsEyebrow": "Fresh Drop",
        "newArrivalsTitle": "Latest Autumn Collection",
        "banner1": {
            "title": "Royal Silk Kurta Edit",
            "eyebrow": "Limited Edition",
            "description": "Crafted from pure Mulberry silk with intricate Zardozi embroidery.",
            "image": "assets/images/products/model-photo-3.jpg",
            "ctaText": "Discover Silk Edit",
            "ctaLink": "pages/customer/products.html?category=silk",
            "isActive": True
        },
        "banner2": {
            "title": "Artisanal Block Prints",
            "eyebrow": "Heritage Craft",
            "description": "Natural dyes and hand-block prints from Sanganer Jaipur.",
            "image": "assets/images/products/model-photo-4.jpg",
            "ctaText": "Explore Craft",
            "ctaLink": "pages/customer/products.html?category=craft",
            "isActive": True
        },
        "heroSlides": [
            {
                "title": "Slide 1 — Silk Royalty",
                "caption": "Luxurious Mulberry silk with hand embroidery",
                "image": "assets/images/products/model-photo-1.jpg",
                "ctaText": "Shop Silk",
                "ctaLink": "pages/customer/products.html?category=silk",
                "displayOrder": 0
            },
            {
                "title": "Slide 2 — Modern Cotton Sets",
                "caption": "Breezy two-piece sets for everyday comfort",
                "image": "assets/images/products/model-photo-2.jpg",
                "ctaText": "Shop Sets",
                "ctaLink": "pages/customer/products.html?category=sets",
                "displayOrder": 1
            }
        ],
        "rotatingModels": [
            {
                "name": "Model Photo 1 — Jaipur Edit",
                "image": "assets/images/products/model-photo-1.jpg",
                "displayOrder": 0
            },
            {
                "name": "Model Photo 2 — Court Edit",
                "image": "assets/images/products/model-photo-2.jpg",
                "displayOrder": 1
            }
        ],
        "contactEmail": "customercare@likshora.com",
        "contactPhone": "+91 9876543210",
        "studioAddress": "Likshora Studio, Bandra West, Mumbai 400050",
        "footerBrandBio": "Where identity meets aura.",
        "copyrightText": "© 2026 Likshora Couture. All rights reserved."
    }

    put_res = client.put('/api/v1/admin/content', json=update_payload, headers=headers)
    assert put_res.status_code == 200

    # 3. Verify customer endpoint fetches updated content directly from DB
    get_res = client.get('/api/v1/content')
    assert get_res.status_code == 200
    updated_data = get_res.get_json()['data']

    assert updated_data['heroTitle'] == "Explore Our New Festive Collection 2026"
    assert updated_data['categoriesTitle'] == "Explore Designer Categories"
    assert updated_data['banner1']['title'] == "Royal Silk Kurta Edit"
    assert updated_data['banner2']['title'] == "Artisanal Block Prints"
    assert len(updated_data['heroSlides']) == 2
    assert updated_data['heroSlides'][0]['title'] == "Slide 1 — Silk Royalty"
    assert len(updated_data['rotatingModels']) == 2
    assert updated_data['rotatingModels'][0]['name'] == "Model Photo 1 — Jaipur Edit"

    # 4. Direct DB Inspection
    with client.application.app_context():
        sc = SiteContent.query.filter_by(key="heroTitle").first()
        assert sc is not None
        assert sc.value == "Explore Our New Festive Collection 2026"

        banners = Banner.query.filter_by(is_active=True).all()
        assert len(banners) == 2

        models = RotatingModel.query.filter_by(is_active=True).all()
        assert len(models) == 2

    print("\n[SUCCESS] All end-to-end pipeline checks passed for Website Content!")
