# Likshora Store — Backup, PITR & Recovery Playbook (Supabase)

> **Important:** Database backups do **not** automatically include Supabase Storage files (`products`, `categories`, `banners`, `website-content`, `videos`). Back up both separately.

## 1. Supabase PostgreSQL Backups
- **Free Tier**: Manual `pg_dump` backups only (no automatic daily backups or PITR).
- **Pro Plan (Recommended for Production)**: Daily automatic backups retained for 7 days.
- **PITR Add-on (Optional)**: Point-in-Time Recovery down to the second (requires Pro plan + PITR add-on enabled in **Supabase Dashboard → Database → Backups**).

## 2. Manual PostgreSQL Backup Command
Run from a secure local machine or CI secret runner (never commit dumps to Git):

```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl -f "likshora_backup_$(date +%Y%m%d).dump"
```

## 3. Supabase Storage Backup
Sync the `products` bucket separately using the Supabase CLI or S3-compatible endpoint configured in **Supabase Dashboard → Storage → Settings**:

```bash
# Example using Supabase CLI / rclone against Storage S3 endpoint
rclone sync supabase-s3:products ./backups/storage-products/
```

## 4. Safe Restore Test Procedure (Non-Production Only)
1. **Never restore directly onto production** without explicit approval and a fresh snapshot.
2. Create a temporary staging Supabase project or local PostgreSQL database.
3. Restore the dump:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-acl -d "$STAGING_DATABASE_URL" likshora_backup_YYYYMMDD.dump
   ```
4. Run row-count verification across critical tables (`users`, `products`, `orders`, `order_items`, `payments`, `categories`, `banners`, `site_contents`).
5. Confirm foreign keys, `customer_activity_logs`, and RLS policies (`public.is_admin()`) are active.

## 5. Emergency Credential Rotation Checklist
- Rotate the **admin password** immediately via Supabase Auth (**Forgot Password** or Dashboard → Authentication → Users).
- Rotate `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `SHIPROCKET_PASSWORD` if any key was ever stored in local scripts or shared outside Render environment variables.
- Never commit `.env` files or debug scripts containing real credentials.
