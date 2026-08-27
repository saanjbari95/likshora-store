import os
from pathlib import Path
import psycopg2
from dotenv import load_dotenv

env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=env_path)

db_url = os.environ.get("DATABASE_URL")
if not db_url:
    raise RuntimeError("DATABASE_URL not found in environment")

print("Connecting to PostgreSQL database...")
conn = psycopg2.connect(db_url)
cur = conn.cursor()

# 1. Add rating column if not exists
print("Ensuring 'rating' column exists in 'products' table...")
cur.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 1) DEFAULT 4.8;")
conn.commit()

# 2. Update existing 5 products
updates = [
    {
        "id": 50,
        "name": "REET",
        "slug": "reet",
        "price": 899.00,
        "compare_at_price": 1999.00,
        "rating": 4.9,
        "description": "Printed soft cotton kurti with a comfortable sleeveless design, perfect for effortless everyday elegance."
    },
    {
        "id": 49,
        "name": "PRTI",
        "slug": "prti",
        "price": 899.00,
        "compare_at_price": 1999.00,
        "rating": 4.9,
        "description": "Soft white cotton kurti with delicate small prints and stylish side corset adjustment for a flattering, comfortable fit."
    },
    {
        "id": 48,
        "name": "NUR",
        "slug": "nur",
        "price": 699.00,
        "compare_at_price": 899.00,
        "rating": 4.7,
        "description": "Pure cotton all-white kurti with a premium, minimal design, crafted for effortless elegance and everyday comfort."
    },
    {
        "id": 51,
        "name": "VANYA",
        "slug": "vanya",
        "price": 799.00,
        "compare_at_price": 999.00,
        "rating": 4.8,
        "description": "Pure cotton printed kurti with long sleeves, designed for a soft, comfortable fit and effortless everyday style."
    },
    {
        "id": 47,
        "name": "NEER",
        "slug": "neer",
        "price": 799.00,
        "compare_at_price": 999.00,
        "rating": 4.8,
        "description": "Comfortable pure cotton printed kurti with a sleeveless design, perfect for easy and stylish daily wear."
    }
]

for item in updates:
    query = """
        UPDATE products
        SET name = %s,
            slug = %s,
            price = %s,
            compare_at_price = %s,
            rating = %s,
            description = %s,
            updated_at = NOW()
        WHERE id = %s;
    """
    cur.execute(query, (
        item["name"],
        item["slug"],
        item["price"],
        item["compare_at_price"],
        item["rating"],
        item["description"],
        item["id"]
    ))
    print(f"Updated product ID {item['id']} ({item['name']}): rows updated = {cur.rowcount}")

conn.commit()

# Verify updated rows
cur.execute("SELECT id, name, slug, price, compare_at_price, rating, description FROM products WHERE id IN (47, 48, 49, 50, 51) ORDER BY id;")
rows = cur.fetchall()
print("\nVERIFICATION OF UPDATED PRODUCTS IN DB:")
for r in rows:
    print(r)

cur.close()
conn.close()
print("Database migration & product update complete!")
