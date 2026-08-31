-- Add the two brands exposed by the repair selector.
-- This migration only creates missing brand rows; it does not touch
-- families, models or repair offers.

INSERT INTO public.brands
  (internal_key, name, slug, h1_prefix, h1_brand, brand_icon,
   breadcrumb_label, breadcrumb_href, public_base_path,
   status, sort_order)
VALUES
  ('google', 'Google Pixel', 'google', 'Réparation', 'Google Pixel',
   '/assets/icons/icon-google-pixel.svg', 'Réparation Google Pixel Lausanne',
   '/reparation-smartphone-express', '/services/reparation-google-pixel',
   'active', 7),
  ('xiaomi', 'Xiaomi', 'xiaomi', 'Réparation', 'Xiaomi',
   '/assets/icons/icon-xiaomi.svg', 'Réparation Xiaomi Lausanne',
   '/reparation-smartphone-express', '/services/reparation-xiaomi',
   'active', 8)
ON CONFLICT DO NOTHING;
