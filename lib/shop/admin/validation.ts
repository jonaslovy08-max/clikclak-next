/*
  lib/shop/admin/validation.ts

  Schémas Zod de la gestion Boutique (admin).
  Exécutés uniquement dans les Server Actions — ne jamais faire confiance
  aux valeurs envoyées par le navigateur. Réexporte ./shared pour les tests.

  Prix : saisis en CHF ("129", "129.90", "129,90", "1'299") et convertis
  en centimes (integer) — même convention que repair_offers.price_cents.
*/

import { z } from 'zod'
import {
  LIMITS,
  SHOP_CATEGORY_STATUSES,
  SHOP_IMAGE_MIME_TYPES,
  SHOP_MAX_IMAGES_PER_PRODUCT,
  SHOP_MAX_IMAGE_BYTES,
  SHOP_PRODUCT_STATUSES,
  SKU_RE,
  SLUG_RE,
  UUID_RE,
  isValidShopImagePath,
} from './shared'

export * from './shared'

/* ── Briques ─────────────────────────────────────────────── */

const CHF_RE = /^\d{1,6}(?:[.,]\d{1,2})?$/

const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function optionalText(max: number, message: string) {
  return z
    .preprocess(trimmed, z.string().max(max, message))
    .transform(v => (v === '' ? null : v))
}

/** "1'299.90" → 129990 ; '' → null ; sinon 'invalid' | 'too_high'. */
export function parseChfToCents(raw: string): number | 'invalid' | 'too_high' | null {
  const cleaned = raw.trim().replace(/[\s'’]/g, '')
  if (cleaned === '') return null
  if (!CHF_RE.test(cleaned)) return 'invalid'
  const cents = Math.round(Number.parseFloat(cleaned.replace(',', '.')) * 100)
  return cents > LIMITS.maxPriceCents ? 'too_high' : cents
}

const chfRequired = z.preprocess(trimmed, z.string()).transform((raw, ctx) => {
  const r = parseChfToCents(raw)
  if (r === null)       { ctx.addIssue({ code: 'custom', message: 'Le prix est obligatoire.' }); return z.NEVER }
  if (r === 'invalid')  { ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex : 129 ou 129.90).' }); return z.NEVER }
  if (r === 'too_high') { ctx.addIssue({ code: 'custom', message: 'Montant maximum : CHF 100’000.' }); return z.NEVER }
  return r
})

const chfOptional = z.preprocess(trimmed, z.string()).transform((raw, ctx) => {
  const r = parseChfToCents(raw)
  if (r === 'invalid')  { ctx.addIssue({ code: 'custom', message: 'Montant invalide (ex : 99 ou 99.90).' }); return z.NEVER }
  if (r === 'too_high') { ctx.addIssue({ code: 'custom', message: 'Montant maximum : CHF 100’000.' }); return z.NEVER }
  return r
})

function intField(label: string, min: number, max: number, fallback: number) {
  const msg = `${label} : nombre entier entre ${min} et ${max}.`
  return z.preprocess(
    v => (v === '' || v === null || v === undefined ? fallback : v),
    z.coerce.number({ error: msg }).int(msg).min(min, msg).max(max, msg),
  )
}

const slugField = z.preprocess(
  v => (typeof v === 'string' ? v.trim().toLowerCase() : ''),
  z.string()
    .min(1, 'Le slug est obligatoire.')
    .max(LIMITS.slug, `Slug : ${LIMITS.slug} caractères maximum.`)
    .regex(SLUG_RE, 'Minuscules, chiffres et tirets uniquement (ex : iphone-13-reconditionne).'),
)

const uuidField = (message: string) => z.string().regex(UUID_RE, message)

/* ── Produits ────────────────────────────────────────────── */

const productFields = z.object({
  name: z.preprocess(trimmed, z.string()
    .min(1, 'Le nom est obligatoire.')
    .max(LIMITS.name, `Nom : ${LIMITS.name} caractères maximum.`)),
  slug: slugField,
  short_description: optionalText(LIMITS.shortDescription, `Description courte : ${LIMITS.shortDescription} caractères maximum.`),
  description:       optionalText(LIMITS.description, `Description : ${LIMITS.description} caractères maximum.`),
  category_id: z.preprocess(
    v => (v === '' || v === null || v === undefined ? null : v),
    uuidField('Catégorie invalide.').nullable(),
  ),
  price_chf:      chfRequired,
  sale_price_chf: chfOptional,
  sku: z
    .preprocess(v => (typeof v === 'string' ? v.trim().toUpperCase() : ''), z.string()
      .max(LIMITS.sku, `SKU : ${LIMITS.sku} caractères maximum.`)
      .refine(v => v === '' || SKU_RE.test(v), 'SKU : lettres, chiffres, point, tiret et underscore uniquement.'))
    .transform(v => (v === '' ? null : v)),
  stock_quantity:      intField('Stock', 0, LIMITS.maxStock, 0),
  low_stock_threshold: intField('Seuil de stock faible', 0, 10_000, 2),
  status:     z.enum(SHOP_PRODUCT_STATUSES, { error: 'Statut invalide.' }),
  sort_order: intField('Ordre', 0, 100_000, 0),
  seo_title:       optionalText(LIMITS.seoTitle, `Titre SEO : ${LIMITS.seoTitle} caractères maximum.`),
  seo_description: optionalText(LIMITS.seoDescription, `Meta description : ${LIMITS.seoDescription} caractères maximum.`),
  seo_noindex: z.preprocess(v => v === 'on' || v === 'true', z.boolean()),
})

type ProductFieldsOutput = z.output<typeof productFields>

function refineSalePrice(data: ProductFieldsOutput, ctx: z.RefinementCtx) {
  if (data.sale_price_chf !== null && data.sale_price_chf >= data.price_chf) {
    ctx.addIssue({
      code: 'custom',
      path: ['sale_price_chf'],
      message: 'Le prix promotionnel doit être inférieur au prix normal.',
    })
  }
}

export const createShopProductSchema = productFields.superRefine(refineSalePrice)

export const updateShopProductSchema = productFields
  .extend({
    product_id:          uuidField('Produit invalide.'),
    expected_updated_at: z.string().min(1, 'Horodatage de contrôle manquant.'),
  })
  .superRefine(refineSalePrice)

export type ShopProductInput = ProductFieldsOutput

/** Colonnes DB depuis la sortie validée du formulaire. */
export function productInputToRow(d: ShopProductInput) {
  return {
    name:                d.name,
    slug:                d.slug,
    short_description:   d.short_description,
    description:         d.description,
    category_id:         d.category_id,
    price_cents:         d.price_chf,
    sale_price_cents:    d.sale_price_chf,
    sku:                 d.sku,
    stock_quantity:      d.stock_quantity,
    low_stock_threshold: d.low_stock_threshold,
    status:              d.status,
    sort_order:          d.sort_order,
    seo_title:           d.seo_title,
    seo_description:     d.seo_description,
    seo_noindex:         d.seo_noindex,
  }
}

export const shopProductStatusSchema = z.object({
  product_id:          uuidField('Produit invalide.'),
  expected_updated_at: z.string().min(1, 'Horodatage de contrôle manquant.'),
  status:              z.enum(SHOP_PRODUCT_STATUSES, { error: 'Statut invalide.' }),
})

export const shopProductStockSchema = z.object({
  product_id:     uuidField('Produit invalide.'),
  stock_quantity: intField('Stock', 0, LIMITS.maxStock, 0),
})

/* ── Catégories ──────────────────────────────────────────── */

const categoryFields = z.object({
  name: z.preprocess(trimmed, z.string()
    .min(1, 'Le nom est obligatoire.')
    .max(LIMITS.categoryName, `Nom : ${LIMITS.categoryName} caractères maximum.`)),
  slug:            slugField,
  description:     optionalText(LIMITS.categoryDescription, `Description : ${LIMITS.categoryDescription} caractères maximum.`),
  seo_title:       optionalText(LIMITS.seoTitle, `Titre SEO : ${LIMITS.seoTitle} caractères maximum.`),
  seo_description: optionalText(LIMITS.seoDescription, `Meta description : ${LIMITS.seoDescription} caractères maximum.`),
  status:          z.enum(SHOP_CATEGORY_STATUSES, { error: 'Statut invalide.' }),
  sort_order:      intField('Ordre', 0, 100_000, 0),
})

export const createShopCategorySchema = categoryFields

export const updateShopCategorySchema = categoryFields.extend({
  category_id:         uuidField('Catégorie invalide.'),
  expected_updated_at: z.string().min(1, 'Horodatage de contrôle manquant.'),
})

export const shopCategoryStatusSchema = z.object({
  category_id: uuidField('Catégorie invalide.'),
  status:      z.enum(SHOP_CATEGORY_STATUSES, { error: 'Statut invalide.' }),
})

/* ── Images ──────────────────────────────────────────────── */

export const registerShopImageSchema = z.object({
  product_id:   uuidField('Produit invalide.'),
  storage_path: z.string().min(1).max(200),
  width:        z.number().int().positive().max(10_000),
  height:       z.number().int().positive().max(10_000),
  size_bytes:   z.number().int().positive().max(SHOP_MAX_IMAGE_BYTES, 'Image trop lourde (5 Mo max).'),
  mime_type:    z.enum(SHOP_IMAGE_MIME_TYPES),
  alt:          optionalText(LIMITS.imageAlt, `Texte alternatif : ${LIMITS.imageAlt} caractères maximum.`),
}).refine(d => isValidShopImagePath(d.product_id, d.storage_path), {
  path:    ['storage_path'],
  message: 'Chemin d’image invalide.',
})

export const updateShopImageAltSchema = z.object({
  image_id: uuidField('Image invalide.'),
  alt:      optionalText(LIMITS.imageAlt, `Texte alternatif : ${LIMITS.imageAlt} caractères maximum.`),
})

export const reorderShopImagesSchema = z.object({
  product_id: uuidField('Produit invalide.'),
  image_ids:  z.array(uuidField('Image invalide.')).min(1).max(SHOP_MAX_IMAGES_PER_PRODUCT),
})

/* ── Utilitaires ─────────────────────────────────────────── */

export function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form'
    ;(out[key] ??= []).push(issue.message)
  }
  return out
}

/** FormData → objet de chaînes (les fichiers sont ignorés). */
export function formDataToObject(formData: FormData): Record<string, string> {
  const obj: Record<string, string> = {}
  formData.forEach((value, key) => {
    if (typeof value === 'string') obj[key] = value
  })
  return obj
}
