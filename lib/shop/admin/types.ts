/*
  lib/shop/admin/types.ts

  Types des données Boutique côté admin (lignes Supabase mappées).
*/

import type { ShopCategoryStatus, ShopProductStatus, ShopStockState } from './shared'

export interface ShopCategoryRow {
  id:                 string
  name:               string
  slug:               string
  description:        string | null
  seo_title:          string | null
  seo_description:    string | null
  status:             ShopCategoryStatus
  sort_order:         number
  updated_at:         string
  productCount:       number   // produits non archivés
  activeProductCount: number
}

export interface ShopProductListRow {
  id:                  string
  name:                string
  slug:                string
  sku:                 string | null
  price_cents:         number
  sale_price_cents:    number | null
  stock_quantity:      number
  low_stock_threshold: number
  stock_state:         ShopStockState
  status:              ShopProductStatus
  sort_order:          number
  updated_at:          string
  category_id:         string | null
  category_name:       string | null
  thumbnail_url:       string | null
}

export interface ShopProductImage {
  id:           string
  storage_path: string
  public_url:   string
  alt:          string | null
  width:        number | null
  height:       number | null
  size_bytes:   number | null
  mime_type:    string
  sort_order:   number
}

export interface ShopProductDetail {
  id:                  string
  category_id:         string | null
  name:                string
  slug:                string
  short_description:   string | null
  description:         string | null
  sku:                 string | null
  price_cents:         number
  sale_price_cents:    number | null
  stock_quantity:      number
  low_stock_threshold: number
  stock_state:         ShopStockState
  status:              ShopProductStatus
  sort_order:          number
  seo_title:           string | null
  seo_description:     string | null
  seo_noindex:         boolean
  published_at:        string | null
  archived_at:         string | null
  created_at:          string
  updated_at:          string
  images:              ShopProductImage[]
}

export interface ShopStats {
  active:     number
  draft:      number
  archived:   number
  categories: number
  outOfStock: number
  lowStock:   number
  onSale:     number
}
