'use client'
/*
  components/admin/shop/CategoryFormModal.tsx

  Modale de création / modification d'une catégorie Boutique
  (+ bouton d'archivage/restauration utilisé dans la liste).
  Réutilise la modale générique OfferModal de l'admin (URL-driven).
*/

import { useRouter } from 'next/navigation'
import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react'
import {
  createShopCategoryAction,
  setShopCategoryStatusAction,
  updateShopCategoryAction,
} from '@/app/(fr)/admin/(dashboard)/boutique/categories/actions'
import { INITIAL_SHOP_ACTION_RESULT, type ShopActionResult } from '@/lib/shop/admin/errors'
import { LIMITS, slugify } from '@/lib/shop/admin/shared'
import type { ShopCategoryRow } from '@/lib/shop/admin/types'
import { OfferModal } from '../OfferModal'
import { btnPrimaryClass, shopInputClass, shopLabelClass, shopTextareaClass } from './ui'

function FieldError({ state, field }: { state: ShopActionResult; field: string }) {
  const msg = state.fieldErrors?.[field]?.[0]
  return msg ? <p className="mt-1 text-xs font-rubik text-red-400">{msg}</p> : null
}

interface ModalProps {
  mode:      'create' | 'edit'
  category?: ShopCategoryRow
  closeHref: string
}

export function CategoryFormModal({ mode, category, closeHref }: ModalProps) {
  const router = useRouter()
  const [state, dispatch, pending] = useActionState<ShopActionResult, FormData>(
    mode === 'create' ? createShopCategoryAction : updateShopCategoryAction,
    INITIAL_SHOP_ACTION_RESULT,
  )
  const [name, setName]               = useState(category?.name ?? '')
  const [slug, setSlug]               = useState(category?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(mode === 'edit')

  useEffect(() => {
    if (state.success) router.push(closeHref)
  }, [state, router, closeHref])

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const fd = new FormData(e.currentTarget)
    startTransition(() => dispatch(fd))
  }

  return (
    <OfferModal title={mode === 'create' ? 'Nouvelle catégorie' : 'Modifier la catégorie'} closeHref={closeHref}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {mode === 'edit' && category && (
          <>
            <input type="hidden" name="category_id" value={category.id} />
            <input type="hidden" name="expected_updated_at" value={category.updated_at} />
          </>
        )}

        <div>
          <label htmlFor="cat-name" className={shopLabelClass}>Nom *</label>
          <input
            id="cat-name"
            name="name"
            type="text"
            maxLength={LIMITS.categoryName}
            value={name}
            onChange={e => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)) }}
            className={shopInputClass}
            autoFocus
          />
          <FieldError state={state} field="name" />
        </div>

        <div>
          <label htmlFor="cat-slug" className={shopLabelClass}>Slug *</label>
          <input
            id="cat-slug"
            name="slug"
            type="text"
            maxLength={LIMITS.slug}
            value={slug}
            onChange={e => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-')) }}
            className={`${shopInputClass} font-mono text-[13px]`}
            spellCheck={false}
          />
          <FieldError state={state} field="slug" />
        </div>

        <div>
          <label htmlFor="cat-description" className={shopLabelClass}>Description</label>
          <textarea
            id="cat-description"
            name="description"
            rows={3}
            maxLength={LIMITS.categoryDescription}
            defaultValue={category?.description ?? ''}
            className={shopTextareaClass}
          />
          <FieldError state={state} field="description" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="cat-status" className={shopLabelClass}>Statut</label>
            <select id="cat-status" name="status" defaultValue={category?.status ?? 'active'} className={`${shopInputClass} cursor-pointer`}>
              <option value="active">Active</option>
              <option value="archived">Archivée</option>
            </select>
          </div>
          <div>
            <label htmlFor="cat-sort" className={shopLabelClass}>Ordre</label>
            <input
              id="cat-sort"
              name="sort_order"
              type="number"
              min={0}
              inputMode="numeric"
              defaultValue={category?.sort_order ?? 0}
              className={`${shopInputClass} tabular-nums`}
            />
            <FieldError state={state} field="sort_order" />
          </div>
        </div>

        <details className="group rounded-btn border border-white/8 px-3 py-2">
          <summary className="cursor-pointer text-xs font-rubik font-medium text-foreground/55 select-none">
            Référencement (SEO)
          </summary>
          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="cat-seo-title" className={shopLabelClass}>Titre SEO <span className="text-foreground/30">(70 max)</span></label>
              <input id="cat-seo-title" name="seo_title" type="text" maxLength={LIMITS.seoTitle} defaultValue={category?.seo_title ?? ''} className={shopInputClass} />
              <FieldError state={state} field="seo_title" />
            </div>
            <div>
              <label htmlFor="cat-seo-desc" className={shopLabelClass}>Meta description <span className="text-foreground/30">(160 max)</span></label>
              <textarea id="cat-seo-desc" name="seo_description" rows={2} maxLength={LIMITS.seoDescription} defaultValue={category?.seo_description ?? ''} className={shopTextareaClass} />
              <FieldError state={state} field="seo_description" />
            </div>
          </div>
        </details>

        {state.message && !state.success && (
          <p role="alert" className={`text-sm font-rubik px-4 py-2.5 rounded-btn border ${
            state.conflict ? 'text-amber-400 bg-amber-400/8 border-amber-400/20' : 'text-red-400 bg-red-400/8 border-red-400/20'
          }`}>
            {state.message}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <a href={closeHref} className="px-4 py-2 rounded-btn text-sm font-rubik text-foreground/55 hover:text-foreground hover:bg-white/5 transition-colors">
            Annuler
          </a>
          <button type="submit" disabled={pending} className={btnPrimaryClass}>
            {pending ? 'Enregistrement…' : mode === 'create' ? 'Créer' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </OfferModal>
  )
}

/* ── Archivage / restauration depuis la liste ────────────── */

export function CategoryStatusButton({ categoryId, status }: { categoryId: string; status: string }) {
  const [state, dispatch, pending] = useActionState<ShopActionResult, FormData>(
    setShopCategoryStatusAction,
    INITIAL_SHOP_ACTION_RESULT,
  )
  const next = status === 'archived' ? 'active' : 'archived'

  function run() {
    const fd = new FormData()
    fd.set('category_id', categoryId)
    fd.set('status', next)
    startTransition(() => dispatch(fd))
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className={`px-3 py-1.5 text-xs rounded-btn font-rubik transition-colors disabled:opacity-50 ${
          next === 'archived'
            ? 'text-foreground/45 hover:text-red-400 hover:bg-red-400/8'
            : 'text-foreground/55 hover:text-foreground hover:bg-white/8'
        }`}
      >
        {pending ? '…' : next === 'archived' ? 'Archiver' : 'Restaurer'}
      </button>
      {state.message && !state.success && (
        <span role="alert" className="max-w-[240px] text-right text-[11px] font-rubik text-red-400">{state.message}</span>
      )}
    </span>
  )
}
