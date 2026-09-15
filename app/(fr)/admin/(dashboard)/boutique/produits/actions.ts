'use server'
/*
  app/admin/(dashboard)/boutique/produits/actions.ts

  Server Actions de la gestion des produits Boutique.
  Chaque action :
    1. vérifie la session (requireAdminProfile) et exige role = 'admin' ;
    2. valide les entrées avec Zod (jamais de confiance dans le navigateur) ;
    3. écrit avec le client Supabase de session → RLS appliqué
       (has_admin_role('admin')). Aucune utilisation de SUPABASE_SECRET_KEY ;
    4. contrôle la concurrence via updated_at (mise à jour conditionnelle).

  Le journal admin_activity_logs est alimenté par trigger (migration 016).
  Les images sont envoyées dans Storage par le navigateur (session admin,
  policies migration 017) puis enregistrées ici.
*/

import { revalidatePath }             from 'next/cache'
import { redirect }                   from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { countShopProductImages }     from '@/lib/shop/admin/queries'
import {
  SHOP_IMAGES_BUCKET,
  SHOP_MAX_IMAGES_PER_PRODUCT,
  createShopProductSchema,
  formDataToObject,
  isUuid,
  productInputToRow,
  registerShopImageSchema,
  reorderShopImagesSchema,
  shopProductStatusSchema,
  shopProductStockSchema,
  updateShopImageAltSchema,
  updateShopProductSchema,
  zodFieldErrors,
} from '@/lib/shop/admin/validation'
import {
  CONFLICT_RESULT,
  FORBIDDEN_RESULT,
  mapShopDbError,
  type ShopActionResult,
} from '@/lib/shop/admin/errors'

/* ── Helpers ─────────────────────────────────────────────── */

async function canWrite(): Promise<boolean> {
  const profile = await requireAdminProfile()
  return profile.role === 'admin'
}

function revalidateShop() {
  revalidatePath('/admin/boutique', 'layout')
}

function validationError(fieldErrors: Record<string, string[]>): ShopActionResult {
  return { success: false, message: 'Erreurs de validation.', fieldErrors }
}

/* ── Création ────────────────────────────────────────────── */

export async function createShopProductAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = createShopProductSchema.safeParse(formDataToObject(formData))
  if (!parsed.success) return validationError(zodFieldErrors(parsed.error))

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_products')
    .insert(productInputToRow(parsed.data))
    .select('id')
    .single()

  if (error) return mapShopDbError(error, 'createShopProduct')

  revalidateShop()
  redirect(`/admin/boutique/produits/${(data as { id: string }).id}?created=1`)
}

/* ── Modification ────────────────────────────────────────── */

export async function updateShopProductAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = updateShopProductSchema.safeParse(formDataToObject(formData))
  if (!parsed.success) return validationError(zodFieldErrors(parsed.error))

  const { product_id, expected_updated_at, ...fields } = parsed.data

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_products')
    .update(productInputToRow(fields))
    .eq('id', product_id)
    .eq('updated_at', expected_updated_at)
    .select('updated_at')

  if (error) return mapShopDbError(error, 'updateShopProduct')
  if (!data || data.length === 0) return CONFLICT_RESULT

  revalidateShop()
  return {
    success:   true,
    message:   'Produit enregistré.',
    updatedAt: (data[0] as { updated_at: string }).updated_at,
  }
}

/* ── Statut (publier / brouillon / archiver / restaurer) ─── */

const STATUS_MESSAGES: Record<string, string> = {
  active:   'Produit publié (actif).',
  draft:    'Produit repassé en brouillon.',
  archived: 'Produit archivé.',
}

export async function setShopProductStatusAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = shopProductStatusSchema.safeParse(formDataToObject(formData))
  if (!parsed.success) return { success: false, message: 'Données invalides.' }

  const { product_id, expected_updated_at, status } = parsed.data

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_products')
    .update({ status })
    .eq('id', product_id)
    .eq('updated_at', expected_updated_at)
    .select('updated_at')

  if (error) return mapShopDbError(error, 'setShopProductStatus')
  if (!data || data.length === 0) return CONFLICT_RESULT

  revalidateShop()
  return {
    success:   true,
    message:   STATUS_MESSAGES[status],
    updatedAt: (data[0] as { updated_at: string }).updated_at,
  }
}

/* ── Stock (ajustement rapide) ───────────────────────────── */

export async function updateShopProductStockAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = shopProductStockSchema.safeParse(formDataToObject(formData))
  if (!parsed.success) return validationError(zodFieldErrors(parsed.error))

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_products')
    .update({ stock_quantity: parsed.data.stock_quantity })
    .eq('id', parsed.data.product_id)
    .select('id')

  if (error) return mapShopDbError(error, 'updateShopProductStock')
  if (!data || data.length === 0) return { success: false, message: 'Produit introuvable.' }

  revalidateShop()
  return { success: true, message: 'Stock mis à jour.' }
}

/* ── Images ──────────────────────────────────────────────── */

export interface RegisterShopImageInput {
  product_id:   string
  storage_path: string
  width:        number
  height:       number
  size_bytes:   number
  mime_type:    string
  alt:          string | null
}

/**
 * Enregistre en base une image déjà envoyée dans Storage par le navigateur.
 * Vérifie : rôle, chemin products/<product_id>/, existence du fichier, limite d'images.
 */
export async function registerShopProductImageAction(
  input: RegisterShopImageInput,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = registerShopImageSchema.safeParse(input)
  if (!parsed.success) return validationError(zodFieldErrors(parsed.error))
  const d = parsed.data

  const supabase = await createSupabaseServerClient()

  const existing = await countShopProductImages(supabase, d.product_id)
  if (existing < 0) return { success: false, message: 'Impossible de vérifier les images existantes.' }
  if (existing >= SHOP_MAX_IMAGES_PER_PRODUCT) {
    return { success: false, message: `Maximum ${SHOP_MAX_IMAGES_PER_PRODUCT} images par produit.` }
  }

  // Le fichier doit réellement exister dans le bucket
  const folder   = `products/${d.product_id}`
  const fileName = d.storage_path.slice(folder.length + 1)
  const { data: objects, error: listError } = await supabase.storage
    .from(SHOP_IMAGES_BUCKET)
    .list(folder, { search: fileName, limit: 1 })
  if (listError || !objects?.some(o => o.name === fileName)) {
    return { success: false, message: 'Fichier introuvable dans le stockage.' }
  }

  const { error } = await supabase.from('shop_product_images').insert({
    product_id:   d.product_id,
    storage_path: d.storage_path,
    alt:          d.alt,
    width:        d.width,
    height:       d.height,
    size_bytes:   d.size_bytes,
    mime_type:    d.mime_type,
    sort_order:   existing,
  })
  if (error) return mapShopDbError(error, 'registerShopProductImage')

  revalidateShop()
  return { success: true, message: 'Image ajoutée.' }
}

export async function updateShopProductImageAltAction(
  input: { image_id: string; alt: string },
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = updateShopImageAltSchema.safeParse(input)
  if (!parsed.success) return validationError(zodFieldErrors(parsed.error))

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_product_images')
    .update({ alt: parsed.data.alt })
    .eq('id', parsed.data.image_id)
    .select('id')

  if (error) return mapShopDbError(error, 'updateShopProductImageAlt')
  if (!data || data.length === 0) return { success: false, message: 'Image introuvable.' }

  revalidateShop()
  return { success: true, message: 'Texte alternatif enregistré.' }
}

export async function reorderShopProductImagesAction(
  input: { product_id: string; image_ids: string[] },
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = reorderShopImagesSchema.safeParse(input)
  if (!parsed.success) return { success: false, message: 'Données invalides.' }
  const { product_id, image_ids } = parsed.data

  const supabase = await createSupabaseServerClient()
  const { data: current, error: readError } = await supabase
    .from('shop_product_images')
    .select('id')
    .eq('product_id', product_id)
  if (readError) return mapShopDbError(readError, 'reorderShopProductImages')

  const currentIds = new Set((current ?? []).map((r: { id: string }) => r.id))
  if (currentIds.size !== image_ids.length || image_ids.some(id => !currentIds.has(id))) {
    return { success: false, message: 'Liste d’images obsolète. Rechargez la page.' }
  }

  const results = await Promise.all(
    image_ids.map((id, index) =>
      supabase.from('shop_product_images').update({ sort_order: index }).eq('id', id).eq('product_id', product_id),
    ),
  )
  const failed = results.find(r => r.error)
  if (failed?.error) return mapShopDbError(failed.error, 'reorderShopProductImages')

  revalidateShop()
  return { success: true, message: 'Ordre des images enregistré.' }
}

export async function deleteShopProductImageAction(imageId: string): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT
  if (!isUuid(imageId)) return { success: false, message: 'Image invalide.' }

  const supabase = await createSupabaseServerClient()
  const { data: image, error: readError } = await supabase
    .from('shop_product_images')
    .select('id, storage_path')
    .eq('id', imageId)
    .maybeSingle()
  if (readError) return mapShopDbError(readError, 'deleteShopProductImage')
  if (!image) return { success: false, message: 'Image introuvable.' }

  const { error } = await supabase.from('shop_product_images').delete().eq('id', imageId)
  if (error) return mapShopDbError(error, 'deleteShopProductImage')

  const { error: removeError } = await supabase.storage
    .from(SHOP_IMAGES_BUCKET)
    .remove([(image as { storage_path: string }).storage_path])
  if (removeError) {
    // La ligne est supprimée : le fichier orphelin est sans impact public (non référencé).
    console.error('[admin/boutique] fichier Storage non supprimé:', removeError.message)
  }

  revalidateShop()
  return { success: true, message: 'Image supprimée.' }
}
