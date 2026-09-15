'use client'
/*
  components/admin/shop/ProductStatusActions.tsx

  Boutons de changement de statut sur la fiche produit :
    brouillon → Publier | Archiver
    actif     → Repasser en brouillon | Archiver
    archivé   → Restaurer (en brouillon)
  L'archivage demande une confirmation.
*/

import { startTransition, useActionState, useState } from 'react'
import { setShopProductStatusAction } from '@/app/(fr)/admin/(dashboard)/boutique/produits/actions'
import { INITIAL_SHOP_ACTION_RESULT, type ShopActionResult } from '@/lib/shop/admin/errors'
import type { ShopProductStatus } from '@/lib/shop/admin/shared'
import { btnDangerClass, btnPrimaryClass, btnSecondaryClass } from './ui'

interface Props {
  productId: string
  status:    ShopProductStatus
  updatedAt: string
}

export function ProductStatusActions({ productId, status, updatedAt }: Props) {
  const [state, dispatch, pending] = useActionState<ShopActionResult, FormData>(
    setShopProductStatusAction,
    INITIAL_SHOP_ACTION_RESULT,
  )
  const [confirmArchive, setConfirmArchive] = useState(false)

  function run(next: ShopProductStatus) {
    const fd = new FormData()
    fd.set('product_id', productId)
    fd.set('expected_updated_at', updatedAt)
    fd.set('status', next)
    setConfirmArchive(false)
    startTransition(() => dispatch(fd))
  }

  return (
    <div className="flex flex-col items-start sm:items-end gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === 'draft' && (
          <button type="button" onClick={() => run('active')} disabled={pending} className={btnPrimaryClass}>
            Publier
          </button>
        )}
        {status === 'active' && (
          <button type="button" onClick={() => run('draft')} disabled={pending} className={btnSecondaryClass}>
            Repasser en brouillon
          </button>
        )}
        {status === 'archived' && (
          <button type="button" onClick={() => run('draft')} disabled={pending} className={btnSecondaryClass}>
            Restaurer
          </button>
        )}

        {status !== 'archived' && (
          confirmArchive ? (
            <>
              <button type="button" onClick={() => run('archived')} disabled={pending} className={btnDangerClass}>
                Confirmer l’archivage
              </button>
              <button
                type="button"
                onClick={() => setConfirmArchive(false)}
                className="h-9 px-3 rounded-btn text-sm font-rubik text-foreground/50 hover:text-foreground hover:bg-white/5 transition-colors"
              >
                Annuler
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmArchive(true)} disabled={pending} className={btnDangerClass}>
              Archiver
            </button>
          )
        )}
      </div>

      {confirmArchive && (
        <p className="text-xs font-rubik text-foreground/40 sm:text-right">
          Le produit sera retiré des listes par défaut. Il reste restaurable.
        </p>
      )}
      {state.message && (
        <p
          role="status"
          className={`text-xs font-rubik ${state.success ? 'text-green-400' : state.conflict ? 'text-amber-400' : 'text-red-400'}`}
        >
          {state.message}
        </p>
      )}
    </div>
  )
}
