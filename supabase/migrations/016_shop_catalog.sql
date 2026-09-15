-- =============================================================================
-- Migration 016 — Catalogue Boutique (produits, catégories, images)
-- =============================================================================
-- Objectif : préparer la gestion des produits de la boutique dans l'admin,
--            SANS toucher aux tables du catalogue de réparations.
--
-- Tables créées :
--   - public.shop_categories
--   - public.shop_products
--   - public.shop_product_images
--
-- Sécurité :
--   - RLS activé sur les trois tables.
--   - Lecture publique (anon) : uniquement les lignes ACTIVES
--     (catégories actives, produits actifs, images de produits actifs).
--   - Lecture de tout le catalogue : admin | editor actifs (has_admin_role('editor')).
--   - Écriture : admin actif uniquement (has_admin_role('admin')).
--   - Pas de suppression de produit ni de catégorie depuis le client :
--     archivage uniquement (status = 'archived').
--   - anon ne lit que les colonnes d'une fiche publique (identifiant, catégorie,
--     nom, slug, descriptions, prix, devise, SEO public, ordre) : SKU, stock,
--     statut, noindex et métadonnées internes ne lui sont pas accordés.
--   - Journal automatique dans admin_activity_logs via trigger SECURITY DEFINER.
--
-- La boutique publique n'est pas modifiée : elle reste pilotée par SHOP_ENABLED
-- et par data/shopProducts.ts tant que l'activation n'est pas décidée.
--
-- À appliquer dans le SQL Editor Supabase : Dashboard → SQL Editor → Run.
-- Idempotente autant que possible (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- =============================================================================


-- ---------------------------------------------------------------------------
-- 1. Table : shop_categories
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.shop_categories (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  slug             text        NOT NULL
                               CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 120),
  description      text        CHECK (description IS NULL OR char_length(description) <= 2000),
  seo_title        text        CHECK (seo_title IS NULL OR char_length(seo_title) <= 70),
  seo_description  text        CHECK (seo_description IS NULL OR char_length(seo_description) <= 160),
  status           text        NOT NULL DEFAULT 'active'
                               CHECK (status IN ('active', 'archived')),
  sort_order       integer     NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_shop_categories_slug UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS idx_shop_categories_status_sort
  ON public.shop_categories (status, sort_order, name);

DROP TRIGGER IF EXISTS trg_shop_categories_updated_at ON public.shop_categories;
CREATE TRIGGER trg_shop_categories_updated_at
  BEFORE UPDATE ON public.shop_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.shop_categories ENABLE ROW LEVEL SECURITY;


-- ---------------------------------------------------------------------------
-- 2. Table : shop_products
-- ---------------------------------------------------------------------------
-- Prix stockés en centimes CHF (integer) — même convention que repair_offers.
-- stock_state est une colonne générée : permet de filtrer "rupture / stock
-- faible" côté PostgREST sans comparaison colonne-à-colonne.

CREATE TABLE IF NOT EXISTS public.shop_products (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id          uuid        REFERENCES public.shop_categories (id) ON DELETE RESTRICT,

  name                 text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  slug                 text        NOT NULL
                                   CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 120),
  short_description    text        CHECK (short_description IS NULL OR char_length(short_description) <= 300),
  description          text        CHECK (description IS NULL OR char_length(description) <= 20000),

  -- Référence interne : majuscules, chiffres, . _ - (unique si renseignée)
  sku                  text        CHECK (sku IS NULL OR sku ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),

  price_cents          integer     NOT NULL CHECK (price_cents >= 0 AND price_cents <= 10000000),
  sale_price_cents     integer     CHECK (sale_price_cents IS NULL OR sale_price_cents >= 0),
  currency             text        NOT NULL DEFAULT 'CHF' CHECK (currency = 'CHF'),

  stock_quantity       integer     NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0 AND stock_quantity <= 100000),
  low_stock_threshold  integer     NOT NULL DEFAULT 2 CHECK (low_stock_threshold >= 0 AND low_stock_threshold <= 10000),
  stock_state          text        GENERATED ALWAYS AS (
                                     CASE
                                       WHEN stock_quantity = 0                    THEN 'out'
                                       WHEN stock_quantity <= low_stock_threshold THEN 'low'
                                       ELSE 'in'
                                     END
                                   ) STORED,

  status               text        NOT NULL DEFAULT 'draft'
                                   CHECK (status IN ('draft', 'active', 'archived')),
  sort_order           integer     NOT NULL DEFAULT 0 CHECK (sort_order >= 0),

  -- SEO
  seo_title            text        CHECK (seo_title IS NULL OR char_length(seo_title) <= 70),
  seo_description      text        CHECK (seo_description IS NULL OR char_length(seo_description) <= 160),
  seo_noindex          boolean     NOT NULL DEFAULT false,

  -- Cycle de vie (renseignés par trigger)
  published_at         timestamptz,
  archived_at          timestamptz,
  created_by           uuid        REFERENCES public.admin_profiles (id) ON DELETE SET NULL,
  updated_by           uuid        REFERENCES public.admin_profiles (id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_shop_products_slug UNIQUE (slug),
  CONSTRAINT uq_shop_products_sku  UNIQUE (sku),
  CONSTRAINT chk_shop_products_sale_price CHECK (
    sale_price_cents IS NULL OR sale_price_cents < price_cents
  )
);

CREATE INDEX IF NOT EXISTS idx_shop_products_status_sort
  ON public.shop_products (status, sort_order, name);
CREATE INDEX IF NOT EXISTS idx_shop_products_category
  ON public.shop_products (category_id);
CREATE INDEX IF NOT EXISTS idx_shop_products_stock_state
  ON public.shop_products (stock_state);
CREATE INDEX IF NOT EXISTS idx_shop_products_updated_at
  ON public.shop_products (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_shop_products_on_sale
  ON public.shop_products (status) WHERE sale_price_cents IS NOT NULL;

-- Horodatage + auteur + cycle de vie.
-- Pas SECURITY DEFINER : la lecture de admin_profiles passe par la policy
-- own_profile_select (id = auth.uid()). Via la Secret key, auth.uid() est NULL.
CREATE OR REPLACE FUNCTION public.shop_products_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin uuid;
BEGIN
  SELECT id INTO v_admin FROM public.admin_profiles WHERE id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(NEW.created_by, v_admin);
    NEW.created_at := now();
  ELSE
    -- Colonnes immuables après création
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;

  NEW.updated_by := v_admin;
  NEW.updated_at := now();

  -- Première publication
  IF NEW.status = 'active' AND NEW.published_at IS NULL THEN
    NEW.published_at := now();
  END IF;

  -- Archivage / désarchivage
  IF NEW.status = 'archived' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'archived' THEN
      NEW.archived_at := now();
    END IF;
  ELSE
    NEW.archived_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_shop_products_before_write ON public.shop_products;
CREATE TRIGGER trg_shop_products_before_write
  BEFORE INSERT OR UPDATE ON public.shop_products
  FOR EACH ROW EXECUTE FUNCTION public.shop_products_before_write();

ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;


-- ---------------------------------------------------------------------------
-- 3. Table : shop_product_images
-- ---------------------------------------------------------------------------
-- storage_path pointe vers le bucket "shop-products" (migration 017).
-- Le chemin est forcé sous products/<product_id>/ par contrainte CHECK.

CREATE TABLE IF NOT EXISTS public.shop_product_images (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    uuid        NOT NULL REFERENCES public.shop_products (id) ON DELETE CASCADE,
  storage_path  text        NOT NULL,
  alt           text        CHECK (alt IS NULL OR char_length(alt) <= 200),
  width         integer     CHECK (width  IS NULL OR width  > 0),
  height        integer     CHECK (height IS NULL OR height > 0),
  size_bytes    integer     CHECK (size_bytes IS NULL OR size_bytes > 0),
  mime_type     text        NOT NULL DEFAULT 'image/webp'
                            CHECK (mime_type IN ('image/webp', 'image/avif', 'image/jpeg', 'image/png')),
  sort_order    integer     NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_shop_product_images_path UNIQUE (storage_path),
  CONSTRAINT chk_shop_product_images_path CHECK (
    storage_path LIKE 'products/' || product_id::text || '/%'
    AND storage_path ~ '^products/[0-9a-f-]{36}/[a-z0-9-]{36}\.(webp|avif|jpg|png)$'
  )
);

CREATE INDEX IF NOT EXISTS idx_shop_product_images_product_sort
  ON public.shop_product_images (product_id, sort_order);

DROP TRIGGER IF EXISTS trg_shop_product_images_updated_at ON public.shop_product_images;
CREATE TRIGGER trg_shop_product_images_updated_at
  BEFORE UPDATE ON public.shop_product_images
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.shop_product_images ENABLE ROW LEVEL SECURITY;


-- ---------------------------------------------------------------------------
-- 4. Journal d'activité automatique
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER : admin_activity_logs n'a pas de policy INSERT pour
-- authenticated (migration 001). La fonction n'est appelable que comme trigger.

CREATE OR REPLACE FUNCTION public.shop_log_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin  uuid;
  v_action text;
  v_old    jsonb;
  v_new    jsonb;
BEGIN
  SELECT id INTO v_admin FROM public.admin_profiles WHERE id = auth.uid();

  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;

  v_action := CASE
    WHEN TG_OP = 'INSERT' THEN 'create'
    WHEN TG_OP = 'DELETE' THEN 'delete'
    WHEN v_new ->> 'status' = 'archived' AND v_old ->> 'status' IS DISTINCT FROM 'archived' THEN 'archive'
    ELSE 'update'
  END;

  INSERT INTO public.admin_activity_logs
    (admin_user_id, action, entity_type, entity_id, old_values, new_values)
  VALUES
    (v_admin, v_action, TG_ARGV[0], COALESCE((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid), v_old, v_new);

  RETURN NULL;  -- trigger AFTER : valeur ignorée
END;
$$;

REVOKE ALL ON FUNCTION public.shop_log_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shop_categories_log ON public.shop_categories;
CREATE TRIGGER trg_shop_categories_log
  AFTER INSERT OR UPDATE OR DELETE ON public.shop_categories
  FOR EACH ROW EXECUTE FUNCTION public.shop_log_activity('shop_category');

DROP TRIGGER IF EXISTS trg_shop_products_log ON public.shop_products;
CREATE TRIGGER trg_shop_products_log
  AFTER INSERT OR UPDATE OR DELETE ON public.shop_products
  FOR EACH ROW EXECUTE FUNCTION public.shop_log_activity('shop_product');

DROP TRIGGER IF EXISTS trg_shop_product_images_log ON public.shop_product_images;
CREATE TRIGGER trg_shop_product_images_log
  AFTER INSERT OR UPDATE OR DELETE ON public.shop_product_images
  FOR EACH ROW EXECUTE FUNCTION public.shop_log_activity('shop_product_image');


-- ---------------------------------------------------------------------------
-- 5. Politiques RLS
-- ---------------------------------------------------------------------------
-- Les policies SELECT sont permissives : elles se combinent en OR.
--   public_* : anon + authenticated → lignes actives uniquement
--   admin_read_* : admin | editor actifs → toutes les lignes
--   admin_insert/update(/delete) : admin actif uniquement

-- ── shop_categories ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "public_read_active_shop_categories" ON public.shop_categories;
CREATE POLICY "public_read_active_shop_categories" ON public.shop_categories
  FOR SELECT TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS "admin_read_shop_categories" ON public.shop_categories;
CREATE POLICY "admin_read_shop_categories" ON public.shop_categories
  FOR SELECT TO authenticated
  USING (public.has_admin_role('editor'));

DROP POLICY IF EXISTS "admin_insert_shop_categories" ON public.shop_categories;
CREATE POLICY "admin_insert_shop_categories" ON public.shop_categories
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role('admin'));

DROP POLICY IF EXISTS "admin_update_shop_categories" ON public.shop_categories;
CREATE POLICY "admin_update_shop_categories" ON public.shop_categories
  FOR UPDATE TO authenticated
  USING (public.has_admin_role('admin'))
  WITH CHECK (public.has_admin_role('admin'));

-- ── shop_products ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "public_read_active_shop_products" ON public.shop_products;
CREATE POLICY "public_read_active_shop_products" ON public.shop_products
  FOR SELECT TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS "admin_read_shop_products" ON public.shop_products;
CREATE POLICY "admin_read_shop_products" ON public.shop_products
  FOR SELECT TO authenticated
  USING (public.has_admin_role('editor'));

DROP POLICY IF EXISTS "admin_insert_shop_products" ON public.shop_products;
CREATE POLICY "admin_insert_shop_products" ON public.shop_products
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role('admin'));

DROP POLICY IF EXISTS "admin_update_shop_products" ON public.shop_products;
CREATE POLICY "admin_update_shop_products" ON public.shop_products
  FOR UPDATE TO authenticated
  USING (public.has_admin_role('admin'))
  WITH CHECK (public.has_admin_role('admin'));

-- ── shop_product_images ─────────────────────────────────────────────────────
-- La sous-requête s'exécute avec les droits ET sous la RLS de l'appelant :
-- pour anon, shop_products ne renvoie que les produits actifs
-- (policy public_read_active_shop_products, status = 'active'), donc seules
-- leurs images sont visibles. Elle ne référence que la colonne id : anon n'a
-- pas le droit de lire shop_products.status (cf. section 6), une référence à
-- status ici provoquerait "permission denied".
DROP POLICY IF EXISTS "public_read_active_shop_product_images" ON public.shop_product_images;
CREATE POLICY "public_read_active_shop_product_images" ON public.shop_product_images
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.shop_products p
    WHERE p.id = shop_product_images.product_id
  ));

DROP POLICY IF EXISTS "admin_read_shop_product_images" ON public.shop_product_images;
CREATE POLICY "admin_read_shop_product_images" ON public.shop_product_images
  FOR SELECT TO authenticated
  USING (public.has_admin_role('editor'));

DROP POLICY IF EXISTS "admin_insert_shop_product_images" ON public.shop_product_images;
CREATE POLICY "admin_insert_shop_product_images" ON public.shop_product_images
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role('admin'));

DROP POLICY IF EXISTS "admin_update_shop_product_images" ON public.shop_product_images;
CREATE POLICY "admin_update_shop_product_images" ON public.shop_product_images
  FOR UPDATE TO authenticated
  USING (public.has_admin_role('admin'))
  WITH CHECK (public.has_admin_role('admin'));

DROP POLICY IF EXISTS "admin_delete_shop_product_images" ON public.shop_product_images;
CREATE POLICY "admin_delete_shop_product_images" ON public.shop_product_images
  FOR DELETE TO authenticated
  USING (public.has_admin_role('admin'));


-- ---------------------------------------------------------------------------
-- 6. Privilèges objet
-- ---------------------------------------------------------------------------
-- Les nouvelles tables ne sont pas exposées automatiquement aux rôles API
-- (cf. supabase/config.toml). GRANT explicites, au plus juste.

REVOKE ALL ON public.shop_categories     FROM anon, authenticated;
REVOKE ALL ON public.shop_products       FROM anon, authenticated;
REVOKE ALL ON public.shop_product_images FROM anon, authenticated;

-- service_role : scripts serveur (import, maintenance)
GRANT ALL ON public.shop_categories     TO service_role;
GRANT ALL ON public.shop_products       TO service_role;
GRANT ALL ON public.shop_product_images TO service_role;

-- anon : lecture seule.
-- Produits : UNIQUEMENT les colonnes d'une fiche publique (liste tenue à jour
-- avec SHOP_PRODUCT_PUBLIC_COLUMNS dans lib/shop/admin/shared.ts).
-- Non lisibles par anon : sku, stock_quantity, low_stock_threshold,
-- stock_state, status, seo_noindex, published_at, archived_at, created_at,
-- updated_at, created_by, updated_by.
-- Conséquences : select('*') et les filtres sur une colonne non accordée
-- (ex. status) sont refusés pour anon ; le filtrage des produits actifs est
-- assuré par la RLS, pas par le client.
-- La RLS (status = 'active') reste appliquée : les quals de policy ne sont
-- pas soumises aux privilèges de colonne de la table ciblée.
GRANT SELECT ON public.shop_categories     TO anon;
GRANT SELECT ON public.shop_product_images TO anon;
GRANT SELECT (
  id, category_id, name, slug, short_description, description,
  price_cents, sale_price_cents, currency,
  seo_title, seo_description, sort_order
) ON public.shop_products TO anon;

-- authenticated : les policies RLS limitent l'accès réel.
-- Pas de DELETE sur produits/catégories : archivage uniquement.
GRANT SELECT, INSERT, UPDATE         ON public.shop_categories     TO authenticated;
GRANT SELECT, INSERT, UPDATE         ON public.shop_products       TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_product_images TO authenticated;


-- ---------------------------------------------------------------------------
-- 7. Catégories initiales (reprises de data/shopProducts.ts)
-- ---------------------------------------------------------------------------
INSERT INTO public.shop_categories (name, slug, sort_order) VALUES
  ('Occasion et neuf',     'occasion-neuf',      10),
  ('Pièces détachées',     'pieces-detachees',   20),
  ('Accessoires / autres', 'accessoires-autres', 30)
ON CONFLICT (slug) DO NOTHING;


-- =============================================================================
-- Vérifications post-migration :
--   SELECT tablename, rowsecurity FROM pg_tables
--     WHERE schemaname = 'public' AND tablename LIKE 'shop_%';
--   SELECT tablename, policyname, roles, cmd FROM pg_policies
--     WHERE schemaname = 'public' AND tablename LIKE 'shop_%' ORDER BY 1, 2;
-- =============================================================================
