-- ============================================================================
-- LIKSHORA STORE — Supabase Activity Logs & Row Level Security (RLS) Migration
-- Safe, idempotent script. Run once in: Supabase Dashboard -> SQL Editor
-- Does NOT drop, reset, or delete any existing tables or records.
-- ============================================================================

-- 1. Create customer_activity_logs table (safe audit trail; NO passwords/tokens/card data)
CREATE TABLE IF NOT EXISTS public.customer_activity_logs (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(64) REFERENCES public.users(id) ON DELETE CASCADE,
  event_type VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40),
  entity_id VARCHAR(64),
  metadata_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_activity_logs_user_id ON public.customer_activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_customer_activity_logs_event_type ON public.customer_activity_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_customer_activity_logs_created_at ON public.customer_activity_logs(created_at DESC);

-- 2. Trusted DB helper to check if the current Supabase Auth user is an Active Admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE (supabase_uid = auth.uid()::text OR id = auth.uid()::text)
      AND role = 'admin'
      AND status = 'Active'
  );
$$;

-- 3. Enable RLS on all application tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_login_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_usages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rotating_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_contents ENABLE ROW LEVEL SECURITY;

-- 4. Public read policies (active storefront catalog & marketing content only)
DROP POLICY IF EXISTS "Public read active categories" ON public.categories;
CREATE POLICY "Public read active categories" ON public.categories
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products" ON public.products
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Public read product images" ON public.product_images;
CREATE POLICY "Public read product images" ON public.product_images
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "Public read active banners" ON public.banners;
CREATE POLICY "Public read active banners" ON public.banners
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Public read active rotating models" ON public.rotating_models;
CREATE POLICY "Public read active rotating models" ON public.rotating_models
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Public read site contents" ON public.site_contents;
CREATE POLICY "Public read site contents" ON public.site_contents
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Public read approved reviews" ON public.reviews;
CREATE POLICY "Public read approved reviews" ON public.reviews
  FOR SELECT USING (status = 'approved' OR user_id = auth.uid()::text OR public.is_admin());

-- 5. Admin full management policies for catalog & content
DROP POLICY IF EXISTS "Admin manage categories" ON public.categories;
CREATE POLICY "Admin manage categories" ON public.categories FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage products" ON public.products;
CREATE POLICY "Admin manage products" ON public.products FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage product images" ON public.product_images;
CREATE POLICY "Admin manage product images" ON public.product_images FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage banners" ON public.banners;
CREATE POLICY "Admin manage banners" ON public.banners FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage rotating models" ON public.rotating_models;
CREATE POLICY "Admin manage rotating models" ON public.rotating_models FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage site contents" ON public.site_contents;
CREATE POLICY "Admin manage site contents" ON public.site_contents FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin manage coupons" ON public.coupons;
CREATE POLICY "Admin manage coupons" ON public.coupons FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 6. Users profile (customers see/edit ONLY own name/phone; CANNOT change role or status!)
DROP POLICY IF EXISTS "Users read own profile" ON public.users;
CREATE POLICY "Users read own profile" ON public.users
  FOR SELECT USING (id = auth.uid()::text OR supabase_uid = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users update own profile without role change" ON public.users;
CREATE POLICY "Users update own profile without role change" ON public.users
  FOR UPDATE
  USING (id = auth.uid()::text OR supabase_uid = auth.uid()::text OR public.is_admin())
  WITH CHECK (
    public.is_admin() OR (
      (id = auth.uid()::text OR supabase_uid = auth.uid()::text)
      AND role = (SELECT u.role FROM public.users u WHERE u.id = users.id)
      AND status = (SELECT u.status FROM public.users u WHERE u.id = users.id)
    )
  );

-- 7. Private customer-owned resources (strict isolation)
DROP POLICY IF EXISTS "Users manage own addresses" ON public.addresses;
CREATE POLICY "Users manage own addresses" ON public.addresses
  FOR ALL USING (user_id = auth.uid()::text OR public.is_admin())
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users manage own cart" ON public.cart_items;
CREATE POLICY "Users manage own cart" ON public.cart_items
  FOR ALL USING (user_id = auth.uid()::text OR public.is_admin())
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users manage own wishlist" ON public.wishlist_items;
CREATE POLICY "Users manage own wishlist" ON public.wishlist_items
  FOR ALL USING (user_id = auth.uid()::text OR public.is_admin())
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users manage own search history" ON public.search_history;
CREATE POLICY "Users manage own search history" ON public.search_history
  FOR ALL USING (user_id = auth.uid()::text OR public.is_admin())
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users read own orders" ON public.orders;
CREATE POLICY "Users read own orders" ON public.orders
  FOR SELECT USING (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Admin manage orders" ON public.orders;
CREATE POLICY "Admin manage orders" ON public.orders
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own order items" ON public.order_items;
CREATE POLICY "Users read own order items" ON public.order_items
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Users read own payments" ON public.payments;
CREATE POLICY "Users read own payments" ON public.payments
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Users read own shipments" ON public.shipments;
CREATE POLICY "Users read own shipments" ON public.shipments
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Users read own tracking events" ON public.shipment_tracking_events;
CREATE POLICY "Users read own tracking events" ON public.shipment_tracking_events
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.shipments s
      JOIN public.orders o ON o.id = s.order_id
      WHERE s.id = shipment_id AND o.user_id = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Users read own coupon usages" ON public.coupon_usages;
CREATE POLICY "Users read own coupon usages" ON public.coupon_usages
  FOR SELECT USING (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users submit own reviews" ON public.reviews;
CREATE POLICY "Users submit own reviews" ON public.reviews
  FOR INSERT WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS "Admin moderate reviews" ON public.reviews;
CREATE POLICY "Admin moderate reviews" ON public.reviews
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 8. Admin-only audit & webhook tables (NO client mutations allowed!)
DROP POLICY IF EXISTS "Admin read login logs" ON public.customer_login_logs;
CREATE POLICY "Admin read login logs" ON public.customer_login_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admin read activity logs" ON public.customer_activity_logs;
CREATE POLICY "Admin read activity logs" ON public.customer_activity_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admin read payment webhooks" ON public.payment_webhook_events;
CREATE POLICY "Admin read payment webhooks" ON public.payment_webhook_events
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admin read shipment webhooks" ON public.shipment_webhook_events;
CREATE POLICY "Admin read shipment webhooks" ON public.shipment_webhook_events
  FOR SELECT USING (public.is_admin());

-- 9. Supabase Storage RLS policies for the public 'products' bucket
DROP POLICY IF EXISTS "Public read products bucket" ON storage.objects;
CREATE POLICY "Public read products bucket" ON storage.objects
  FOR SELECT USING (bucket_id = 'products');

DROP POLICY IF EXISTS "Admin upload products bucket" ON storage.objects;
CREATE POLICY "Admin upload products bucket" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'products' AND public.is_admin());

DROP POLICY IF EXISTS "Admin update products bucket" ON storage.objects;
CREATE POLICY "Admin update products bucket" ON storage.objects
  FOR UPDATE USING (bucket_id = 'products' AND public.is_admin());

DROP POLICY IF EXISTS "Admin delete products bucket" ON storage.objects;
CREATE POLICY "Admin delete products bucket" ON storage.objects
  FOR DELETE USING (bucket_id = 'products' AND public.is_admin());
