/*
  lib/shop/admin/shared.ts

  Constantes et helpers purs de la gestion Boutique.
  Sans dépendance (pas de zod) : importable par les Client Components sans
  alourdir leur bundle, par les Server Components et par les tests tsx.
  Les schémas de validation sont dans ./validation.ts (Server Actions).
*/

export const SHOP_PRODUCT_STATUSES  = ['draft', 'active', 'archived'] as const
export const SHOP_CATEGORY_STATUSES = ['active', 'archived'] as const
export const SHOP_STOCK_STATES      = ['in', 'low', 'out'] as const
export const SHOP_PRODUCT_SORTS     = ['order', 'name', 'updated', 'price_asc', 'price_desc', 'stock'] as const

export type ShopProductStatus  = typeof SHOP_PRODUCT_STATUSES[number]
export type ShopCategoryStatus = typeof SHOP_CATEGORY_STATUSES[number]
export type ShopStockState     = typeof SHOP_STOCK_STATES[number]
export type ShopProductSort    = typeof SHOP_PRODUCT_SORTS[number]

export const SHOP_IMAGES_BUCKET          = 'shop-products'
export const SHOP_MAX_IMAGES_PER_PRODUCT = 12
export const SHOP_MAX_IMAGE_BYTES        = 5 * 1024 * 1024
export const SHOP_IMAGE_MIME_TYPES       = ['image/webp', 'image/avif', 'image/jpeg', 'image/png'] as const

export const SHOP_PRODUCTS_PAGE_SIZE = 25

/**
 * Colonnes de shop_products lisibles par anon (GRANT SELECT de la migration 016).
 * Une future fiche publique doit sélectionner explicitement ces colonnes :
 * select('*') est refusé pour anon.
 */
export const SHOP_PRODUCT_PUBLIC_COLUMNS = [
  'id', 'category_id', 'name', 'slug', 'short_description', 'description',
  'price_cents', 'sale_price_cents', 'currency',
  'seo_title', 'seo_description', 'sort_order',
] as const

/** Colonnes de shop_products jamais lisibles par anon. */
export const SHOP_PRODUCT_PRIVATE_COLUMNS = [
  'sku', 'stock_quantity', 'low_stock_threshold', 'stock_state', 'status', 'seo_noindex',
  'published_at', 'archived_at', 'created_at', 'updated_at', 'created_by', 'updated_by',
] as const

/** Racine des fiches produit publiques (inchangée, boutique encore désactivée). */
export const SHOP_PUBLIC_BASE_PATH = '/shop-reparation-smartphone-lausanne'

export const LIMITS = {
  name:                200,
  categoryName:        120,
  slug:                120,
  shortDescription:    300,
  description:         20000,
  categoryDescription: 2000,
  seoTitle:            70,
  seoDescription:      160,
  sku:                 64,
  imageAlt:            200,
  maxPriceCents:       10_000_000,   // CHF 100'000.–
  maxStock:            100_000,
} as const

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const SKU_RE  = /^[A-Z0-9][A-Z0-9._-]{0,63}$/
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

/** "Écran iPhone 13 — Qualité OLED" → "ecran-iphone-13-qualite-oled" */
export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/&/g, ' et ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, '')
}

/** Centimes → valeur de champ de formulaire ("129", "129.90"). */
export function centsToChfInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return ''
  const francs = Math.trunc(cents / 100)
  const rappen = cents % 100
  return rappen === 0 ? String(francs) : `${francs}.${String(rappen).padStart(2, '0')}`
}

/** Centimes → affichage suisse ("CHF 1’299.–", "CHF 49.90"). */
export function formatChf(cents: number): string {
  const sign   = cents < 0 ? '-' : ''
  const abs    = Math.abs(cents)
  const francs = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '’')
  const rappen = abs % 100
  return `CHF ${sign}${francs}.${rappen === 0 ? '–' : String(rappen).padStart(2, '0')}`
}

/** Pourcentage de remise arrondi (0 si le prix promo n'est pas inférieur). */
export function discountPercent(priceCents: number, saleCents: number): number {
  if (priceCents <= 0 || saleCents >= priceCents) return 0
  return Math.round((1 - saleCents / priceCents) * 100)
}

/** Date courte fr-CH (fuseau Europe/Zurich). */
export function formatShopDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' })
}

/**
 * Nettoie une recherche libre avant de l'injecter dans un filtre PostgREST or().
 * Supprime les caractères réservés de la syntaxe (, ( ) " \ * % :) et limite la longueur.
 */
export function sanitizeSearch(raw: string | null | undefined): string {
  return (raw ?? '')
    .replace(/[,()"\\*%:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

/** Chemin Storage attendu : products/<product_id>/<uuid>.<ext> */
export function isValidShopImagePath(productId: string, path: string): boolean {
  if (!isUuid(productId)) return false
  const m = /^products\/([0-9a-f-]{36})\/[a-z0-9-]{36}\.(webp|avif|jpg|png)$/.exec(path)
  return !!m && m[1] === productId.toLowerCase()
}

/* ── Paramètres de liste (URL → filtres) ─────────────────── */

export interface ShopProductListFilters {
  search:   string
  category: string                            // uuid | 'none' | ''
  status:   ShopProductStatus | 'all' | ''    // '' = non archivés
  stock:    ShopStockState | ''
  sort:     ShopProductSort
  onSale:   boolean
  page:     number
}

export const DEFAULT_PRODUCT_FILTERS: ShopProductListFilters = {
  search: '', category: '', status: '', stock: '', sort: 'order', onSale: false, page: 1,
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | '' {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : ''
}

export function parseProductListParams(params: Record<string, string | undefined>): ShopProductListFilters {
  const page = Number.parseInt(params.page ?? '1', 10)
  return {
    search:   sanitizeSearch(params.search),
    category: params.category === 'none' || isUuid(params.category) ? (params.category as string) : '',
    status:   params.status === 'all' ? 'all' : pick(params.status, SHOP_PRODUCT_STATUSES),
    stock:    pick(params.stock, SHOP_STOCK_STATES),
    sort:     pick(params.sort, SHOP_PRODUCT_SORTS) || 'order',
    onSale:   params.promo === '1',
    page:     Number.isFinite(page) && page > 0 ? Math.min(page, 1000) : 1,
  }
}
