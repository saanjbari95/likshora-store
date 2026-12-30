"""
Read-only Supabase PostgreSQL -> JSON Backup + Cloudflare D1 Seed SQL Exporter.
Does NOT modify or delete anything in Supabase.

Usage:
  export DATABASE_URL="postgresql://..."
  export SUPABASE_URL="https://xxxx.supabase.co"
  export SUPABASE_SERVICE_ROLE_KEY="..."
  python cloudflare-worker/scripts/export_supabase_to_d1.py
"""
import json
import os
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import psycopg2
import psycopg2.extras
import requests

TABLES_IN_FK_ORDER = [
    "users",
    "customer_login_logs",
    "addresses",
    "categories",
    "products",
    "product_images",
    "cart_items",
    "wishlist_items",
    "coupons",
    "orders",
    "order_items",
    "coupon_usages",
    "payments",
    "payment_webhook_events",
    "shipments",
    "shipment_webhook_events",
    "shipment_tracking_events",
    "search_history",
    "reviews",
    "banners",
    "rotating_models",
    "site_contents",
]


def json_default(obj):
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return float(obj)
    return str(obj)


def sql_literal(val):
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float, Decimal)):
        return str(val)
    if isinstance(val, (datetime, date)):
        s = val.isoformat()
    else:
        s = str(val)
    return "'" + s.replace("'", "''") + "'"


def export_postgres(backup_dir: Path):
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise SystemExit("ERROR: DATABASE_URL is not set.")

    conn = psycopg2.connect(db_url)
    conn.set_session(readonly=True)
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    sql_lines = ["PRAGMA foreign_keys = OFF;"]
    counts = {}

    for table in TABLES_IN_FK_ORDER:
        cur.execute("SELECT to_regclass(%s) AS tbl;", (f"public.{table}",))
        if cur.fetchone()["tbl"] is None:
            print(f"SKIP (not found): {table}")
            continue

        cur.execute(f'SELECT * FROM "{table}";')
        rows = cur.fetchall()
        counts[table] = len(rows)

        (backup_dir / f"{table}.json").write_text(
            json.dumps(rows, indent=2, default=json_default),
            encoding="utf-8",
        )

        for row in rows:
            data = dict(row)
            if table == "users":
                # Drop password_hash (Firebase owns auth!) & rename supabase_uid
                data.pop("password_hash", None)
                if "supabase_uid" in data:
                    data["legacy_supabase_uid"] = data.pop("supabase_uid")
                data.setdefault("firebase_uid", None)
            cols = ", ".join(f'"{k}"' for k in data.keys())
            vals = ", ".join(sql_literal(v) for v in data.values())
            sql_lines.append(f'INSERT OR REPLACE INTO "{table}" ({cols}) VALUES ({vals});')

        print(f"EXPORTED {table}: {len(rows)} rows")

    sql_lines.append("PRAGMA foreign_keys = ON;")
    (backup_dir / "seed_d1_data.sql").write_text("\n".join(sql_lines) + "\n", encoding="utf-8")
    (backup_dir / "row_counts.json").write_text(json.dumps(counts, indent=2), encoding="utf-8")
    conn.close()


def export_storage(backup_dir: Path, bucket: str = "products"):
    supa_url = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    supa_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not supa_url or not supa_key:
        print("SKIP Storage backup: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.")
        return

    headers = {"apikey": supa_key, "Authorization": f"Bearer {supa_key}"}
    list_res = requests.post(
        f"{supa_url}/storage/v1/object/list/{bucket}",
        headers=headers,
        json={"prefix": "", "limit": 1000, "offset": 0},
        timeout=30,
    )
    list_res.raise_for_status()
    out_dir = backup_dir / "storage" / bucket
    out_dir.mkdir(parents=True, exist_ok=True)
    for item in list_res.json():
        name = item.get("name")
        if not name or item.get("id") is None:
            continue
        file_res = requests.get(f"{supa_url}/storage/v1/object/public/{bucket}/{name}", timeout=30)
        if file_res.ok:
            (out_dir / name).write_bytes(file_res.content)
            print(f"DOWNLOADED storage/{bucket}/{name}")


if __name__ == "__main__":
    backup_root = Path("supabase_backup")
    backup_root.mkdir(parents=True, exist_ok=True)
    export_postgres(backup_root)
    export_storage(backup_root, bucket="products")
    print("DONE. Backup saved under ./supabase_backup/")
