'use client'
/*
  components/admin/shop/ProductForm.tsx

  Formulaire de création / modification d'un produit Boutique.

  - Soumission via onSubmit + dispatch (pas de <form action>) : les champs
    ne sont pas réinitialisés par React en cas d'erreur de validation.
  - Slug généré depuis le nom tant qu'il n'est pas modifié à la main.
  - Compteurs SEO + aperçu de résultat de recherche.
  - Contrôle de concurrence : expected_updated_at (le plus récent connu).
  - readOnly (rôle editor) : tous les champs désactivés, pas de bouton.
*/

import Link from 'next/link'
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  createShopProductAction,
  updateShopProductAction,
} from '@/app/(fr)/admin/(dashboard)/boutique/produits/actions'
import { INITIAL_SHOP_ACTION_RESULT, type ShopActionResult } from '@/lib/shop/admin/errors'
import {
  LIMITS,
  SHOP_PUBLIC_BASE_PATH,
  centsToChfInput,
  discountPercent,
  formatChf,
  slugify,
} from '@/lib/shop/admin/shared'
import type { ShopProductDetail } from '@/lib/shop/admin/types'
import {
  btnPrimaryClass,
  btnSecondaryClass,
  shopCardClass,
  shopInputClass,
  shopLabelClass,
  shopTextareaClass,
} from './ui'

interface CategoryOption {
  id:     string
  name:   string
  status: string
}

interface Props {
  mode:       'create' | 'edit'
  readOnly:   boolean
  categories: CategoryOption[]
  product?:   ShopProductDetail
}

/* ── Sous-composants ─────────────────────────────────────── */

function FieldError({ state, field }: { state: ShopActionResult; field: string }) {
  const msg = state.fieldErrors?.[field]?.[0]
  if (!msg) return null
  return <p id={`${field}-error`} className="mt-1 text-xs font-rubik text-red-400">{msg}</p>
}

function Counter({ value, max }: { value: string; max: number }) {
  const n = value.length
  const color = n > max ? 'text-red-400' : n > max * 0.9 ? 'text-amber-400' : 'text-foreground/30'
  return <span className={`text-[11px] font-rubik tabular-nums ${color}`}>{n}/{max}</span>
}

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className={`${shopCardClass} p-4 sm:p-5`}>
      <header className="mb-4">
        <h2 className="text-sm font-rubik font-semibold text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-xs font-rubik text-foreground/40">{description}</p>}
      </header>
      <div className="space-y-4">{children}</div>
    </section>
  )
}

/** Conversion souple pour l'aperçu (la validation stricte est côté serveur). */
function previewCents(v: string): number | null {
  const c = v.trim().replace(/[\s'’]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(c)) return null
  return Math.round(Number.parseFloat(c) * 100)
}

function latest(...values: (string | undefined)[]): string {
  // Horodatages ISO PostgREST au même format : l'ordre lexical suit l'ordre chronologique
  return values.filter((v): v is string => !!v).sort().pop() ?? ''
}

/* ── Formulaire ──────────────────────────────────────────── */

export function ProductForm({ mode, readOnly, categories, product }: Props) {
  const [state, dispatch, pending] = useActionState<ShopActionResult, FormData>(
    mode === 'create' ? createShopProductAction : updateShopProductAction,
    INITIAL_SHOP_ACTION_RESULT,
  )

  const [name, setName]               = useState(product?.name ?? '')
  const [slug, setSlug]               = useState(product?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(mode === 'edit')
  const [shortDesc, setShortDesc]     = useState(product?.short_description ?? '')
  const [seoTitle, setSeoTitle]       = useState(product?.seo_title ?? '')
  const [seoDesc, setSeoDesc]         = useState(product?.seo_description ?? '')
  const [price, setPrice]             = useState(centsToChfInput(product?.price_cents))
  const [salePrice, setSalePrice]     = useState(centsToChfInput(product?.sale_price_cents))
  const [dirty, setDirty]             = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const expectedUpdatedAt = latest(state.updatedAt, product?.updated_at)

  /* Après succès : plus de modifications en attente */
  useEffect(() => {
    if (state.success) setDirty(false)
  }, [state])

  /* Focus sur le premier champ en erreur */
  useEffect(() => {
    const first = state.fieldErrors ? Object.keys(state.fieldErrors)[0] : undefined
    if (!first) return
    const el = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)
    el?.focus()
  }, [state])

  /* Avertissement si on quitte la page avec des modifications non enregistrées */
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (readOnly || pending) return
    const formData = new FormData(e.currentTarget)
    startTransition(() => dispatch(formData))
  }

  const errorProps = (field: string) =>
    state.fieldErrors?.[field]
      ? { 'aria-invalid': true as const, 'aria-describedby': `${field}-error` }
      : {}

  const priceCents = previewCents(price)
  const saleCents  = salePrice.trim() ? previewCents(salePrice) : null
  const slugChanged = mode === 'edit' && product && slug !== product.slug

  const visibleCategories = categories.filter(c => c.status === 'active' || c.id === product?.category_id)

  const showMessage = !!state.message && !(state.success && dirty)

  return (
    <form ref={formRef} onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate className="space-y-6">
      {mode === 'edit' && product && (
        <>
          <input type="hidden" name="product_id" value={product.id} />
          <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
        </>
      )}

      <fieldset disabled={readOnly} className="min-w-0 grid gap-6 lg:grid-cols-3">

        {/* ── Colonne principale ─────────────────────────── */}
        <div className="lg:col-span-2 space-y-6 min-w-0">

          <Card title="Informations">
            <div>
              <label htmlFor="name" className={shopLabelClass}>Nom du produit *</label>
              <input
                id="name"
                name="name"
                type="text"
                required
                maxLength={LIMITS.name}
                value={name}
                onChange={e => {
                  setName(e.target.value)
                  if (!slugTouched) setSlug(slugify(e.target.value))
                }}
                className={shopInputClass}
                placeholder="ex : iPhone 13 128 Go reconditionné"
                {...errorProps('name')}
              />
              <FieldError state={state} field="name" />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="slug" className={shopLabelClass}>Slug (URL) *</label>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => { setSlug(slugify(name)); setSlugTouched(true); setDirty(true) }}
                    className="mb-1 text-[11px] font-rubik text-foreground/40 hover:text-accent transition-colors"
                  >
                    Générer depuis le nom
                  </button>
                )}
              </div>
              <div className="flex items-stretch min-w-0">
                <span className="hidden sm:flex items-center px-2.5 rounded-l-btn border border-r-0 border-white/12 bg-white/[0.03] text-[11px] font-rubik text-foreground/30 whitespace-nowrap">
                  …/shop/
                </span>
                <input
                  id="slug"
                  name="slug"
                  type="text"
                  required
                  maxLength={LIMITS.slug}
                  value={slug}
                  onChange={e => {
                    setSlugTouched(true)
                    setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))
                  }}
                  className={`${shopInputClass} sm:rounded-l-none font-mono text-[13px]`}
                  placeholder="iphone-13-128-go-reconditionne"
                  spellCheck={false}
                  autoCapitalize="off"
                  {...errorProps('slug')}
                />
              </div>
              <FieldError state={state} field="slug" />
              {slugChanged && (
                <p className="mt-1 text-xs font-rubik text-amber-400">
                  Le slug change l’URL publique du produit. À éviter après publication.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="short_description" className={shopLabelClass}>Description courte</label>
                <Counter value={shortDesc} max={LIMITS.shortDescription} />
              </div>
              <textarea
                id="short_description"
                name="short_description"
                rows={2}
                value={shortDesc}
                onChange={e => setShortDesc(e.target.value)}
                className={shopTextareaClass}
                placeholder="Résumé affiché dans les listes (1 à 2 phrases)."
                {...errorProps('short_description')}
              />
              <FieldError state={state} field="short_description" />
            </div>

            <div>
              <label htmlFor="description" className={shopLabelClass}>Description complète</label>
              <textarea
                id="description"
                name="description"
                rows={10}
                maxLength={LIMITS.description}
                defaultValue={product?.description ?? ''}
                className={shopTextareaClass}
                placeholder="État, caractéristiques, contenu de la boîte, garantie…"
                {...errorProps('description')}
              />
              <FieldError state={state} field="description" />
            </div>
          </Card>

          <Card title="Référencement (SEO)" description="Laisser vide pour utiliser le nom et la description courte.">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="seo_title" className={shopLabelClass}>Titre SEO</label>
                <Counter value={seoTitle} max={LIMITS.seoTitle} />
              </div>
              <input
                id="seo_title"
                name="seo_title"
                type="text"
                value={seoTitle}
                onChange={e => setSeoTitle(e.target.value)}
                className={shopInputClass}
                placeholder={name || 'Titre affiché dans Google'}
                {...errorProps('seo_title')}
              />
              <FieldError state={state} field="seo_title" />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="seo_description" className={shopLabelClass}>Meta description</label>
                <Counter value={seoDesc} max={LIMITS.seoDescription} />
              </div>
              <textarea
                id="seo_description"
                name="seo_description"
                rows={2}
                value={seoDesc}
                onChange={e => setSeoDesc(e.target.value)}
                className={shopTextareaClass}
                placeholder={shortDesc || 'Description affichée dans les résultats de recherche'}
                {...errorProps('seo_description')}
              />
              <FieldError state={state} field="seo_description" />
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                name="seo_noindex"
                defaultChecked={product?.seo_noindex ?? false}
                className="mt-0.5 w-4 h-4 rounded accent-[#ccff33]"
              />
              <span className="text-sm font-rubik text-foreground/70">
                Ne pas indexer ce produit
                <span className="block text-xs text-foreground/35">Ajoute noindex même si le produit est actif.</span>
              </span>
            </label>

            {/* Aperçu résultat de recherche */}
            <div className="rounded-btn border border-white/8 bg-black/20 p-3 min-w-0" aria-label="Aperçu Google">
              <p className="text-[11px] font-rubik text-foreground/35 truncate">
                clikclak.ch › {SHOP_PUBLIC_BASE_PATH.slice(1)} › {slug || '…'}
              </p>
              <p className="mt-0.5 text-[15px] font-rubik text-[#8ab4f8] truncate">
                {seoTitle || name || 'Titre du produit'}
              </p>
              <p className="mt-0.5 text-xs font-rubik text-foreground/50 line-clamp-2">
                {seoDesc || shortDesc || 'La description courte sera utilisée si la meta description est vide.'}
              </p>
            </div>
          </Card>
        </div>

        {/* ── Colonne latérale ───────────────────────────── */}
        <div className="space-y-6 min-w-0">

          <Card title="Publication">
            <div>
              <label htmlFor="status" className={shopLabelClass}>Statut</label>
              <select
                id="status"
                name="status"
                defaultValue={product?.status ?? 'draft'}
                className={`${shopInputClass} cursor-pointer`}
              >
                <option value="draft">Brouillon — non visible</option>
                <option value="active">Actif — prêt à la vente</option>
                <option value="archived">Archivé</option>
              </select>
              <p className="mt-1 text-[11px] font-rubik text-foreground/35">
                La boutique publique reste « en construction » tant qu’elle n’est pas activée.
              </p>
            </div>

            <div>
              <label htmlFor="category_id" className={shopLabelClass}>Catégorie</label>
              <select
                id="category_id"
                name="category_id"
                defaultValue={product?.category_id ?? ''}
                className={`${shopInputClass} cursor-pointer`}
                {...errorProps('category_id')}
              >
                <option value="">Sans catégorie</option>
                {visibleCategories.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.status === 'archived' ? ' (archivée)' : ''}
                  </option>
                ))}
              </select>
              <FieldError state={state} field="category_id" />
            </div>

            <div>
              <label htmlFor="sort_order" className={shopLabelClass}>Ordre d’affichage</label>
              <input
                id="sort_order"
                name="sort_order"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                defaultValue={product?.sort_order ?? 0}
                className={`${shopInputClass} tabular-nums`}
                {...errorProps('sort_order')}
              />
              <p className="mt-1 text-[11px] font-rubik text-foreground/35">Plus petit = affiché en premier.</p>
              <FieldError state={state} field="sort_order" />
            </div>
          </Card>

          <Card title="Prix">
            <div>
              <label htmlFor="price_chf" className={shopLabelClass}>Prix (CHF) *</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-rubik text-foreground/35 pointer-events-none">CHF</span>
                <input
                  id="price_chf"
                  name="price_chf"
                  type="text"
                  inputMode="decimal"
                  required
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  className={`${shopInputClass} pl-11 tabular-nums`}
                  placeholder="129.90"
                  {...errorProps('price_chf')}
                />
              </div>
              <FieldError state={state} field="price_chf" />
            </div>

            <div>
              <label htmlFor="sale_price_chf" className={shopLabelClass}>
                Prix promotionnel <span className="text-foreground/30">(facultatif)</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-rubik text-foreground/35 pointer-events-none">CHF</span>
                <input
                  id="sale_price_chf"
                  name="sale_price_chf"
                  type="text"
                  inputMode="decimal"
                  value={salePrice}
                  onChange={e => setSalePrice(e.target.value)}
                  className={`${shopInputClass} pl-11 tabular-nums`}
                  placeholder="—"
                  {...errorProps('sale_price_chf')}
                />
              </div>
              <FieldError state={state} field="sale_price_chf" />
              {!state.fieldErrors?.sale_price_chf && priceCents !== null && saleCents !== null && (
                saleCents < priceCents ? (
                  <p className="mt-1 text-xs font-rubik text-accent/80">
                    −{discountPercent(priceCents, saleCents)} % · {formatChf(saleCents)} au lieu de {formatChf(priceCents)}
                  </p>
                ) : (
                  <p className="mt-1 text-xs font-rubik text-amber-400">Doit être inférieur au prix normal.</p>
                )
              )}
            </div>
          </Card>

          <Card title="Inventaire">
            <div>
              <label htmlFor="sku" className={shopLabelClass}>Référence / SKU</label>
              <input
                id="sku"
                name="sku"
                type="text"
                maxLength={LIMITS.sku}
                defaultValue={product?.sku ?? ''}
                className={`${shopInputClass} uppercase font-mono text-[13px]`}
                placeholder="IP13-128-BLK-A"
                spellCheck={false}
                autoCapitalize="characters"
                {...errorProps('sku')}
              />
              <FieldError state={state} field="sku" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="stock_quantity" className={shopLabelClass}>Quantité en stock</label>
                <input
                  id="stock_quantity"
                  name="stock_quantity"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  defaultValue={product?.stock_quantity ?? 0}
                  className={`${shopInputClass} tabular-nums`}
                  {...errorProps('stock_quantity')}
                />
                <FieldError state={state} field="stock_quantity" />
              </div>
              <div>
                <label htmlFor="low_stock_threshold" className={shopLabelClass}>Seuil « faible »</label>
                <input
                  id="low_stock_threshold"
                  name="low_stock_threshold"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  defaultValue={product?.low_stock_threshold ?? 2}
                  className={`${shopInputClass} tabular-nums`}
                  {...errorProps('low_stock_threshold')}
                />
                <FieldError state={state} field="low_stock_threshold" />
              </div>
            </div>
          </Card>
        </div>
      </fieldset>

      {/* ── Barre d'enregistrement ────────────────────────── */}
      {!readOnly && (
        <div className="sticky bottom-0 z-20 -mx-6 lg:-mx-8 px-6 lg:px-8 py-3 bg-background/95 backdrop-blur border-t border-white/8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="status" aria-live="polite" className="text-sm font-rubik min-h-5">
              {showMessage ? (
                <span className={
                  state.success ? 'text-green-400' : state.conflict ? 'text-amber-400' : 'text-red-400'
                }>
                  {state.message}
                </span>
              ) : dirty ? (
                <span className="text-foreground/40">Modifications non enregistrées</span>
              ) : null}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <Link href="/admin/boutique/produits" className={btnSecondaryClass}>
                {mode === 'create' ? 'Annuler' : 'Retour'}
              </Link>
              <button type="submit" disabled={pending} className={btnPrimaryClass}>
                {pending ? 'Enregistrement…' : mode === 'create' ? 'Créer le produit' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  )
}
