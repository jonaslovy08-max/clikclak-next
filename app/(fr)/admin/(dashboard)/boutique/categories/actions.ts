'use server'
/*
  app/admin/(dashboard)/boutique/categories/actions.ts

  Server Actions des catégories Boutique.
  Même contrat que les actions produits : rôle admin, Zod, client de session
  (RLS), contrôle de concurrence via updated_at. Pas de suppression :
  archivage uniquement.
*/

import { revalidatePath }             from 'next/cache'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import {
  createShopCategorySchema,
  formDataToObject,
  shopCategoryStatusSchema,
  updateShopCategorySchema,
  zodFieldErrors,
} from '@/lib/shop/admin/validation'
import {
  CONFLICT_RESULT,
  FORBIDDEN_RESULT,
  mapShopDbError,
  type ShopActionResult,
} from '@/lib/shop/admin/errors'

async function canWrite(): Promise<boolean> {
  const profile = await requireAdminProfile()
  return profile.role === 'admin'
}

function revalidateShop() {
  revalidatePath('/admin/boutique', 'layout')
}

export async function createShopCategoryAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = createShopCategorySchema.safeParse(formDataToObject(formData))
  if (!parsed.success) {
    return { success: false, message: 'Erreurs de validation.', fieldErrors: zodFieldErrors(parsed.error) }
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.from('shop_categories').insert(parsed.data)
  if (error) return mapShopDbError(error, 'createShopCategory')

  revalidateShop()
  return { success: true, message: 'Catégorie créée.' }
}

export async function updateShopCategoryAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = updateShopCategorySchema.safeParse(formDataToObject(formData))
  if (!parsed.success) {
    return { success: false, message: 'Erreurs de validation.', fieldErrors: zodFieldErrors(parsed.error) }
  }

  const { category_id, expected_updated_at, ...fields } = parsed.data

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('shop_categories')
    .update(fields)
    .eq('id', category_id)
    .eq('updated_at', expected_updated_at)
    .select('updated_at')

  if (error) return mapShopDbError(error, 'updateShopCategory')
  if (!data || data.length === 0) return CONFLICT_RESULT

  revalidateShop()
  return { success: true, message: 'Catégorie enregistrée.' }
}

export async function setShopCategoryStatusAction(
  _prev: ShopActionResult,
  formData: FormData,
): Promise<ShopActionResult> {
  if (!(await canWrite())) return FORBIDDEN_RESULT

  const parsed = shopCategoryStatusSchema.safeParse(formDataToObject(formData))
  if (!parsed.success) return { success: false, message: 'Données invalides.' }

  const { category_id, status } = parsed.data
  const supabase = await createSupabaseServerClient()

  // Une catégorie contenant des produits actifs ne peut pas être archivée
  if (status === 'archived') {
    const { count, error: countError } = await supabase
      .from('shop_products')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', category_id)
      .eq('status', 'active')
    if (countError) return mapShopDbError(countError, 'setShopCategoryStatus')
    if ((count ?? 0) > 0) {
      return {
        success: false,
        message: `${count} produit${count! > 1 ? 's' : ''} actif${count! > 1 ? 's' : ''} dans cette catégorie. Déplacez-les ou archivez-les d’abord.`,
      }
    }
  }

  const { data, error } = await supabase
    .from('shop_categories')
    .update({ status })
    .eq('id', category_id)
    .select('id')

  if (error) return mapShopDbError(error, 'setShopCategoryStatus')
  if (!data || data.length === 0) return { success: false, message: 'Catégorie introuvable.' }

  revalidateShop()
  return { success: true, message: status === 'archived' ? 'Catégorie archivée.' : 'Catégorie restaurée.' }
}
