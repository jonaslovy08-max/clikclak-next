/*
  lib/shop/admin/errors.ts

  Résultat unifié des Server Actions Boutique et traduction des erreurs
  PostgreSQL/PostgREST en messages lisibles. Aucun détail SQL n'est renvoyé
  au navigateur. Module pur (testable avec tsx).
*/

export interface ShopActionResult {
  success:      boolean
  message:      string
  fieldErrors?: Record<string, string[]>
  conflict?:    boolean
  /** Nouveau updated_at après une mise à jour (contrôle de concurrence). */
  updatedAt?:   string
}

export const INITIAL_SHOP_ACTION_RESULT: ShopActionResult = { success: false, message: '' }

interface DbError {
  code?:    string
  message:  string
  details?: string | null
}

const UNIQUE_FIELDS: Record<string, { field: string; message: string }> = {
  uq_shop_products_slug:   { field: 'slug', message: 'Ce slug est déjà utilisé par un autre produit.' },
  uq_shop_products_sku:    { field: 'sku',  message: 'Ce SKU est déjà utilisé par un autre produit.' },
  uq_shop_categories_slug: { field: 'slug', message: 'Ce slug est déjà utilisé par une autre catégorie.' },
}

export function mapShopDbError(error: DbError, context: string): ShopActionResult {
  const text = `${error.message} ${error.details ?? ''}`

  if (error.code === '23505') {
    for (const [constraint, info] of Object.entries(UNIQUE_FIELDS)) {
      if (text.includes(constraint)) {
        return { success: false, message: 'Erreurs de validation.', fieldErrors: { [info.field]: [info.message] } }
      }
    }
    return { success: false, message: 'Cette valeur existe déjà.' }
  }

  if (error.code === '23503') {
    return { success: false, message: 'Erreurs de validation.', fieldErrors: { category_id: ['Catégorie introuvable.'] } }
  }

  if (error.code === '23514') {
    if (text.includes('chk_shop_products_sale_price')) {
      return {
        success: false,
        message: 'Erreurs de validation.',
        fieldErrors: { sale_price_chf: ['Le prix promotionnel doit être inférieur au prix normal.'] },
      }
    }
    return { success: false, message: 'Données refusées par la base (contrainte non respectée).' }
  }

  if (error.code === '42501' || /row-level security/i.test(error.message)) {
    return { success: false, message: 'Action non autorisée. Rôle admin actif requis.' }
  }

  console.error(`[admin/boutique] ${context}:`, error.code ?? '', error.message)
  return { success: false, message: 'Une erreur est survenue. Veuillez réessayer.' }
}

export const FORBIDDEN_RESULT: ShopActionResult = {
  success: false,
  message: 'Rôle admin requis. Votre compte est en lecture seule.',
}

export const CONFLICT_RESULT: ShopActionResult = {
  success:  false,
  conflict: true,
  message:  'Cet élément a été modifié entre-temps. Rechargez la page pour récupérer la dernière version.',
}
