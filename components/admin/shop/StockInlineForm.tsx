'use client'
/*
  components/admin/shop/StockInlineForm.tsx

  Ajustement rapide de la quantité en stock depuis l'écran Stock.
  Boutons − / + puis "OK" pour enregistrer la valeur absolue.
*/

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react'
import { updateShopProductStockAction } from '@/app/(fr)/admin/(dashboard)/boutique/produits/actions'
import { INITIAL_SHOP_ACTION_RESULT, type ShopActionResult } from '@/lib/shop/admin/errors'

interface Props {
  productId:   string
  productName: string
  quantity:    number
}

export function StockInlineForm({ productId, productName, quantity }: Props) {
  const [state, dispatch, pending] = useActionState<ShopActionResult, FormData>(
    updateShopProductStockAction,
    INITIAL_SHOP_ACTION_RESULT,
  )
  const [value, setValue] = useState(String(quantity))

  /* Resynchronise après revalidation serveur */
  useEffect(() => { setValue(String(quantity)) }, [quantity])

  const parsed  = Number.parseInt(value, 10)
  const valid   = /^\d+$/.test(value) && parsed <= 100_000
  const changed = valid && parsed !== quantity

  function step(delta: number) {
    const base = valid ? parsed : quantity
    setValue(String(Math.max(0, base + delta)))
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!changed || pending) return
    startTransition(() => dispatch(new FormData(e.currentTarget)))
  }

  const stepBtn = `
    w-8 h-8 flex items-center justify-center rounded-btn
    border border-white/10 text-foreground/55
    hover:text-foreground hover:bg-white/5
    disabled:opacity-40 transition-colors duration-220
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60
  `

  return (
    <form onSubmit={onSubmit} className="flex flex-col items-end gap-1">
      <input type="hidden" name="product_id" value={productId} />
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => step(-1)} disabled={pending} className={stepBtn} aria-label={`Retirer une unité — ${productName}`}>
          −
        </button>
        <input
          name="stock_quantity"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={e => setValue(e.target.value.replace(/[^\d]/g, ''))}
          disabled={pending}
          aria-label={`Quantité en stock — ${productName}`}
          aria-invalid={!valid || undefined}
          className="w-16 h-8 px-2 rounded-btn bg-white/5 border border-white/12 text-center text-sm font-rubik text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-accent/50"
        />
        <button type="button" onClick={() => step(1)} disabled={pending} className={stepBtn} aria-label={`Ajouter une unité — ${productName}`}>
          +
        </button>
        <button
          type="submit"
          disabled={!changed || pending}
          className="h-8 px-3 rounded-btn text-xs font-rubik font-semibold bg-accent text-primary-foreground hover:bg-accent/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-220"
        >
          {pending ? '…' : 'OK'}
        </button>
      </div>
      {state.message && !pending && (
        <p role="status" className={`text-[11px] font-rubik ${state.success ? 'text-green-400' : 'text-red-400'}`}>
          {state.success ? 'Enregistré' : state.fieldErrors?.stock_quantity?.[0] ?? state.message}
        </p>
      )}
    </form>
  )
}
