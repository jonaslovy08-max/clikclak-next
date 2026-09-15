/*
  lib/shop/admin/queries.ts

  Requêtes de lecture Boutique pour l'admin.
  Client Supabase de session (RLS) créé via createSupabaseServerClient() :
  jamais la Secret key.

  Performances (~150 produits) : pagination serveur (range + count), filtres
  indexés (status, category_id, stock_state), une seule image embarquée par
  ligne de liste.
*/

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PaginatedResult } from '@/lib/admin/types'
import {
  SHOP_IMAGES_BUCKET,
  SHOP_PRODUCTS_PAGE_SIZE,
  isUuid,
  type ShopProductListFilters,
} from './shared'
import type {
  ShopCategoryRow,
  ShopProductDetail,
  ShopProductImage,
  ShopProductListRow,
  ShopStats,
} from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

export function shopImagePublicUrl(client: SupabaseClient, path: string): string {
  return client.storage.from(SHOP_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl
}

/* ── Statistiques ────────────────────────────────────────── */

async function count(
  client: SupabaseClient,
  table: string,
  apply: (q: any) => any = q => q,
): Promise<number> {
  const { count: n, error } = await apply(
    client.from(table).select('id', { count: 'exact', head: true }),
  )
  if (error) {
    console.error(`[shop/queries] count ${table}:`, error.message)
    return -1
  }
  return n ?? 0
}

export async function getShopStats(client: SupabaseClient): Promise<ShopStats> {
  const [active, draft, archived, categories, outOfStock, lowStock, onSale] = await Promise.all([
    count(client, 'shop_products',   q => q.eq('status', 'active')),
    count(client, 'shop_products',   q => q.eq('status', 'draft')),
    count(client, 'shop_products',   q => q.eq('status', 'archived')),
    count(client, 'shop_categories', q => q.eq('status', 'active')),
    count(client, 'shop_products',   q => q.eq('status', 'active').eq('stock_state', 'out')),
    count(client, 'shop_products',   q => q.eq('status', 'active').eq('stock_state', 'low')),
    count(client, 'shop_products',   q => q.eq('status', 'active').not('sale_price_cents', 'is', null)),
  ])
  return { active, draft, archived, categories, outOfStock, lowStock, onSale }
}

/* ── Catégories ──────────────────────────────────────────── */

export async function getShopCategories(client: SupabaseClient): Promise<ShopCategoryRow[]> {
  const [cats, prods] = await Promise.all([
    client
      .from('shop_categories')
      .select('id, name, slug, description, seo_title, seo_description, status, sort_order, updated_at')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    client.from('shop_products').select('category_id, status').limit(5000),
  ])

  if (cats.error) {
    console.error('[shop/queries] getShopCategories:', cats.error.message)
    return []
  }

  const counts = new Map<string, { all: number; active: number }>()
  for (const p of (prods.data ?? []) as { category_id: string | null; status: string }[]) {
    if (!p.category_id || p.status === 'archived') continue
    const c = counts.get(p.category_id) ?? { all: 0, active: 0 }
    c.all += 1
    if (p.status === 'active') c.active += 1
    counts.set(p.category_id, c)
  }

  return (cats.data ?? []).map((c: any) => ({
    ...c,
    productCount:       counts.get(c.id)?.all ?? 0,
    activeProductCount: counts.get(c.id)?.active ?? 0,
  }))
}

export async function getShopCategoryById(
  client: SupabaseClient,
  id: string,
): Promise<ShopCategoryRow | null> {
  if (!isUuid(id)) return null
  const { data, error } = await client
    .from('shop_categories')
    .select('id, name, slug, description, seo_title, seo_description, status, sort_order, updated_at')
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return null
  return { ...(data as any), productCount: 0, activeProductCount: 0 }
}

/* ── Produits — liste ────────────────────────────────────── */

const LIST_COLUMNS = `
  id, name, slug, sku, price_cents, sale_price_cents,
  stock_quantity, low_stock_threshold, stock_state, status, sort_order, updated_at,
  category_id,
  shop_categories ( name ),
  shop_product_images ( storage_path, sort_order )
`

export async function listShopProducts(
  client: SupabaseClient,
  filters: ShopProductListFilters,
  pageSize: number = SHOP_PRODUCTS_PAGE_SIZE,
): Promise<PaginatedResult<ShopProductListRow> & { error: boolean }> {
  let q: any = client.from('shop_products').select(LIST_COLUMNS, { count: 'exact' })

  if (filters.status === 'all')  { /* aucun filtre */ }
  else if (filters.status)       q = q.eq('status', filters.status)
  else                           q = q.neq('status', 'archived')

  if (filters.category === 'none') q = q.is('category_id', null)
  else if (filters.category)       q = q.eq('category_id', filters.category)

  if (filters.stock)  q = q.eq('stock_state', filters.stock)
  if (filters.onSale) q = q.not('sale_price_cents', 'is', null)

  if (filters.search) {
    const s = `"*${filters.search}*"`
    q = q.or(`name.ilike.${s},sku.ilike.${s},slug.ilike.${s}`)
  }

  switch (filters.sort) {
    case 'name':       q = q.order('name', { ascending: true }); break
    case 'updated':    q = q.order('updated_at', { ascending: false }); break
    case 'price_asc':  q = q.order('price_cents', { ascending: true }); break
    case 'price_desc': q = q.order('price_cents', { ascending: false }); break
    case 'stock':      q = q.order('stock_quantity', { ascending: true }).order('name', { ascending: true }); break
    default:           q = q.order('sort_order', { ascending: true }).order('name', { ascending: true })
  }

  const from = (filters.page - 1) * pageSize
  q = q
    .order('sort_order', { referencedTable: 'shop_product_images', ascending: true })
    .limit(1, { referencedTable: 'shop_product_images' })
    .range(from, from + pageSize - 1)

  const { data, count: total, error } = await q
  if (error) {
    console.error('[shop/queries] listShopProducts:', error.message)
    return { data: [], count: 0, page: filters.page, pageSize, error: true }
  }

  const rows: ShopProductListRow[] = (data ?? []).map((p: any) => {
    const img = (p.shop_product_images ?? [])[0]
    return {
      id:                  p.id,
      name:                p.name,
      slug:                p.slug,
      sku:                 p.sku,
      price_cents:         p.price_cents,
      sale_price_cents:    p.sale_price_cents,
      stock_quantity:      p.stock_quantity,
      low_stock_threshold: p.low_stock_threshold,
      stock_state:         p.stock_state,
      status:              p.status,
      sort_order:          p.sort_order,
      updated_at:          p.updated_at,
      category_id:         p.category_id,
      category_name:       p.shop_categories?.name ?? null,
      thumbnail_url:       img ? shopImagePublicUrl(client, img.storage_path) : null,
    }
  })

  return { data: rows, count: total ?? 0, page: filters.page, pageSize, error: false }
}

/* ── Produits — détail ───────────────────────────────────── */

export async function getShopProductById(
  client: SupabaseClient,
  id: string,
): Promise<ShopProductDetail | null> {
  if (!isUuid(id)) return null

  const { data, error } = await client
    .from('shop_products')
    .select(`
      id, category_id, name, slug, short_description, description, sku,
      price_cents, sale_price_cents, stock_quantity, low_stock_threshold, stock_state,
      status, sort_order, seo_title, seo_description, seo_noindex,
      published_at, archived_at, created_at, updated_at,
      shop_product_images ( id, storage_path, alt, width, height, size_bytes, mime_type, sort_order )
    `)
    .eq('id', id)
    .order('sort_order', { referencedTable: 'shop_product_images', ascending: true })
    .maybeSingle()

  if (error) {
    console.error('[shop/queries] getShopProductById:', error.message)
    return null
  }
  if (!data) return null

  const { shop_product_images, ...product } = data as any
  const images: ShopProductImage[] = (shop_product_images ?? []).map((img: any) => ({
    ...img,
    public_url: shopImagePublicUrl(client, img.storage_path),
  }))

  return { ...product, images }
}

/** Nombre d'images d'un produit (limite par produit). */
export async function countShopProductImages(client: SupabaseClient, productId: string): Promise<number> {
  return count(client, 'shop_product_images', q => q.eq('product_id', productId))
}
