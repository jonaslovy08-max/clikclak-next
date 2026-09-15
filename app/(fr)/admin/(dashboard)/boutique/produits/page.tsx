/*
  app/admin/(dashboard)/boutique/produits/page.tsx → /admin/boutique/produits

  Liste des produits Boutique : recherche (nom, SKU, slug), filtres
  (catégorie, statut, stock, promotion), tri et pagination côté serveur.
  URL : ?search=&category=&status=&stock=&promo=1&sort=&page=
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { getShopCategories, listShopProducts } from '@/lib/shop/admin/queries'
import { formatShopDate, parseProductListParams } from '@/lib/shop/admin/shared'
import { FilterBar }       from '@/components/admin/FilterBar'
import { Pagination }      from '@/components/admin/Pagination'
import { ShopSetupNotice } from '@/components/admin/shop/ShopSetupNotice'
import { PriceStack, ProductStatusBadge, ProductThumb, StockBadge } from '@/components/admin/shop/ShopBadges'
import { btnPrimaryClass, tableHeadCellClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Produits' }

export default async function ShopProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  const params   = await searchParams
  const profile  = await requireAdminProfile()
  const isAdmin  = profile.role === 'admin'
  const supabase = await createSupabaseServerClient()
  const filters  = parseProductListParams(params)

  const [result, categories] = await Promise.all([
    listShopProducts(supabase, filters),
    getShopCategories(supabase),
  ])

  const hasFilters = !!(filters.search || filters.category || filters.status || filters.stock || filters.onSale)

  return (
    <div className="space-y-6">

      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-rubik text-foreground/35">
            <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
          </p>
          <h1 className="text-2xl font-rubik font-bold text-foreground">Produits</h1>
          <p className="mt-1 text-sm font-rubik text-foreground/40">
            {result.count.toLocaleString('fr-CH')} produit{result.count > 1 ? 's' : ''}
            {hasFilters ? ' correspondant aux filtres' : filters.status === '' ? ' (hors archivés)' : ''}
          </p>
        </div>
        {isAdmin ? (
          <Link href="/admin/boutique/produits/nouveau" className={btnPrimaryClass}>
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
              <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Nouveau produit
          </Link>
        ) : (
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-btn text-xs font-rubik text-amber-400 bg-amber-400/8 border border-amber-400/20">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden />
            Lecture seule
          </span>
        )}
      </div>

      {result.error && <ShopSetupNotice />}

      <FilterBar
        searchPlaceholder="Nom, SKU ou slug…"
        selects={[
          {
            name: 'category', label: 'Catégorie', allLabel: 'Catégorie — toutes',
            options: [
              ...categories.map(c => ({ value: c.id, label: c.status === 'archived' ? `${c.name} (archivée)` : c.name })),
              { value: 'none', label: 'Sans catégorie' },
            ],
          },
          {
            name: 'status', label: 'Statut', allLabel: 'Statut — hors archivés',
            options: [
              { value: 'active',   label: 'Actifs' },
              { value: 'draft',    label: 'Brouillons' },
              { value: 'archived', label: 'Archivés' },
              { value: 'all',      label: 'Tous les statuts' },
            ],
          },
          {
            name: 'stock', label: 'Stock', allLabel: 'Stock — tous',
            options: [
              { value: 'in',  label: 'En stock' },
              { value: 'low', label: 'Stock faible' },
              { value: 'out', label: 'Rupture' },
            ],
          },
          {
            name: 'promo', label: 'Promotion', allLabel: 'Promotion — toutes',
            options: [{ value: '1', label: 'En promotion' }],
          },
          {
            name: 'sort', label: 'Tri', allLabel: 'Tri — ordre d’affichage',
            options: [
              { value: 'name',       label: 'Nom (A → Z)' },
              { value: 'updated',    label: 'Dernière modification' },
              { value: 'price_asc',  label: 'Prix croissant' },
              { value: 'price_desc', label: 'Prix décroissant' },
              { value: 'stock',      label: 'Stock croissant' },
            ],
          },
        ]}
      />

      {result.data.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center rounded-card border border-white/8">
          <svg width="40" height="40" viewBox="0 0 18 18" fill="none" className="mb-4 text-foreground/12" aria-hidden>
            <path d="M3.5 6h11l-1 10h-9l-1-10zM6.5 6V4.5a2.5 2.5 0 0 1 5 0V6" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="text-sm font-rubik text-foreground/35">
            {hasFilters ? 'Aucun produit ne correspond à ces filtres.' : 'Aucun produit dans la boutique pour le moment.'}
          </p>
          {hasFilters ? (
            <Link href="/admin/boutique/produits" className="mt-3 text-sm font-rubik text-accent hover:underline">
              Réinitialiser les filtres
            </Link>
          ) : isAdmin && !result.error && (
            <Link href="/admin/boutique/produits/nouveau" className="mt-3 text-sm font-rubik text-accent hover:underline">
              Créer le premier produit
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* ── Table desktop (md+) ───────────────── */}
          <div className="hidden md:block overflow-x-auto rounded-card border border-white/8">
            <table className="w-full text-sm font-rubik">
              <thead>
                <tr className="border-b border-white/8">
                  <th scope="col" className={`${tableHeadCellClass} w-[38%]`}>Produit</th>
                  <th scope="col" className={tableHeadCellClass}>Catégorie</th>
                  <th scope="col" className={tableHeadCellClass}>Prix</th>
                  <th scope="col" className={tableHeadCellClass}>Stock</th>
                  <th scope="col" className={tableHeadCellClass}>Statut</th>
                  <th scope="col" className={`${tableHeadCellClass} hidden xl:table-cell`}>Modifié</th>
                  <th scope="col" className={`${tableHeadCellClass} text-right`}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {result.data.map(p => (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb url={p.thumbnail_url} alt="" />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/boutique/produits/${p.id}`}
                            className="block font-medium text-foreground truncate hover:text-accent transition-colors"
                          >
                            {p.name}
                          </Link>
                          <span className="block text-[11px] text-foreground/35 truncate font-mono">
                            {p.sku ?? p.slug}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-foreground/55 text-xs">{p.category_name ?? <span className="text-foreground/25">—</span>}</td>
                    <td className="px-4 py-3"><PriceStack priceCents={p.price_cents} saleCents={p.sale_price_cents} /></td>
                    <td className="px-4 py-3"><StockBadge state={p.stock_state} quantity={p.stock_quantity} /></td>
                    <td className="px-4 py-3"><ProductStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-xs text-foreground/35 tabular-nums hidden xl:table-cell">{formatShopDate(p.updated_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/boutique/produits/${p.id}`}
                        className="px-3 py-1.5 text-xs rounded-btn font-rubik text-foreground/55 hover:text-foreground hover:bg-white/8 transition-colors"
                        aria-label={`${isAdmin ? 'Modifier' : 'Voir'} ${p.name}`}
                      >
                        {isAdmin ? 'Modifier' : 'Voir'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ── Cartes mobile (<md) ───────────────── */}
          <ul className="md:hidden space-y-3">
            {result.data.map(p => (
              <li key={p.id}>
                <Link
                  href={`/admin/boutique/produits/${p.id}`}
                  className="block rounded-card border border-white/8 p-4 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <ProductThumb url={p.thumbnail_url} alt="" className="w-14 h-14" />
                    <div className="flex-1 min-w-0">
                      <p className="font-rubik font-medium text-foreground text-sm leading-snug">{p.name}</p>
                      <p className="text-[11px] text-foreground/35 truncate mt-0.5">
                        {p.category_name ?? 'Sans catégorie'}{p.sku ? ` · ${p.sku}` : ''}
                      </p>
                      <div className="mt-2"><PriceStack priceCents={p.price_cents} saleCents={p.sale_price_cents} /></div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <ProductStatusBadge status={p.status} />
                    <StockBadge state={p.stock_state} quantity={p.stock_quantity} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.count}
            baseUrl="/admin/boutique/produits"
            searchParams={params}
          />
        </>
      )}
    </div>
  )
}
