-- =============================================================================
-- Migration 017 — Bucket Storage des images produits boutique
-- =============================================================================
-- Prérequis : migration 016 (public.shop_products).
--
-- Bucket "shop-products" :
--   - public = true  → les images sont servies par URL publique (CDN Supabase),
--     indispensable pour les fiches produit publiques.
--     Les objets d'un produit en brouillon ne sont PAS listables (pas de policy
--     SELECT pour anon) ; leur chemin contient deux UUID aléatoires
--     (products/<product_uuid>/<image_uuid>.webp) et n'est donc pas devinable.
--   - 5 Mo max par fichier (les images sont compressées en WebP avant envoi).
--   - Types autorisés : webp, avif, jpeg, png.
--
-- Écriture : admin actif uniquement, uniquement sous products/<id produit existant>/.
-- Aucune clé service_role n'est nécessaire : l'upload se fait avec la session
-- de l'administrateur connecté, contrôlée par ces policies.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shop-products',
  'shop-products',
  true,
  5242880,
  ARRAY['image/webp', 'image/avif', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;


-- ── Lecture/listing : admin | editor ────────────────────────────────────────
DROP POLICY IF EXISTS "shop_products_objects_admin_select" ON storage.objects;
CREATE POLICY "shop_products_objects_admin_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'shop-products'
    AND public.has_admin_role('editor')
  );

-- ── Upload : admin, sous products/<uuid d'un produit existant>/ ─────────────
DROP POLICY IF EXISTS "shop_products_objects_admin_insert" ON storage.objects;
CREATE POLICY "shop_products_objects_admin_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'shop-products'
    AND public.has_admin_role('admin')
    AND array_length(storage.foldername(name), 1) = 2
    AND (storage.foldername(name))[1] = 'products'
    AND EXISTS (
      SELECT 1 FROM public.shop_products p
      WHERE p.id::text = (storage.foldername(name))[2]
    )
  );

-- ── Remplacement : admin ────────────────────────────────────────────────────
DROP POLICY IF EXISTS "shop_products_objects_admin_update" ON storage.objects;
CREATE POLICY "shop_products_objects_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'shop-products'
    AND public.has_admin_role('admin')
  )
  WITH CHECK (
    bucket_id = 'shop-products'
    AND public.has_admin_role('admin')
  );

-- ── Suppression : admin ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS "shop_products_objects_admin_delete" ON storage.objects;
CREATE POLICY "shop_products_objects_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'shop-products'
    AND public.has_admin_role('admin')
  );

-- =============================================================================
-- Vérification :
--   SELECT id, public, file_size_limit, allowed_mime_types
--     FROM storage.buckets WHERE id = 'shop-products';
--   SELECT policyname, cmd FROM pg_policies
--     WHERE schemaname = 'storage' AND policyname LIKE 'shop_products_objects_%';
-- =============================================================================
