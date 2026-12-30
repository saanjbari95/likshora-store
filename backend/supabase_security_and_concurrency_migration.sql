-- =============================================================================
-- LIKSHORA STORE — Optimistic Concurrency Control & Performance Indexes
-- Safe, idempotent migration: preserves all existing Supabase data.
-- Run inside Supabase Dashboard -> SQL Editor (after supabase_rls_and_activity_migration.sql).
-- =============================================================================

BEGIN;

-- 1. Add optimistic concurrency `version` column to admin-editable tables
ALTER TABLE public.products        ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE public.categories      ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE public.banners         ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE public.rotating_models ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE public.site_contents   ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- 2. Performance & scalability indexes for high-frequency queries
CREATE INDEX IF NOT EXISTS idx_products_active_created_at
  ON public.products (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_category_active_price
  ON public.products (category_id, is_active, price);

CREATE INDEX IF NOT EXISTS idx_orders_user_created_at
  ON public.orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_status_created_at
  ON public.orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_order_status
  ON public.payments (order_id, status);

CREATE INDEX IF NOT EXISTS idx_login_logs_timestamp
  ON public.customer_login_logs (timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_created
  ON public.customer_activity_logs (user_id, created_at DESC);

-- 3. Auto-protect user role/status escalation via trigger (defense-in-depth alongside RLS)
CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.role() = 'authenticated') AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized role change blocked';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Unauthorized account status change blocked';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_user_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_user_privilege_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_user_privilege_escalation();

-- 4. Keep Supabase Realtime enabled cleanly for catalog & live admin dashboards (safe if already added)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.banners;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.site_contents;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END;
$$;

COMMIT;
