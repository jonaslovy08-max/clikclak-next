/*
  app/admin/(dashboard)/boutique/stock/page.tsx → /admin/boutique/stock

  Suivi du stock des produits non archivés, du plus faible au plus élevé.
  Ajustement rapide de la quantité (admin uniquement).
  URL : ?stock=out|low|in&search=&page=
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { getShopStats, listShopProducts } from '@/lib/shop/admin/queries'
import { parseProductListParams }     from '@/lib/shop/admin/shared'
import { FilterBar }       from '@/components/admin/FilterBar'
import { Pagination }      from '@/components/admin/Pagination'
import { StatCard }        from '@/components/admin/StatCard'
import { ShopSetupNotice } from '@/components/admin/shop/ShopSetupNotice'
import { StockInlineForm } from '@/components/admin/shop/StockInlineForm'
import { ProductStatusBadge, ProductThumb, StockBadge } from '@/components/admin/shop/ShopBadges'
import { tableHeadCellClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Stock' }

const PAGE_SIZE = 50

export default async function ShopStockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  const params   = await searchParams
  const profile  = await requireAdminProfile()
  const isAdmin  = profile.role === 'admin'
  const supabase = await createSupabaseServerClient()

  const filters = { ...parseProductListParams(params), status: '' as const, sort: 'stock' as const, onSale: false, category: '' }

  const [result, stats] = await Promise.all([
    listShopProducts(supabase, filters, PAGE_SIZE),
    getShopStats(supabase),
  ])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-rubik text-foreground/35">
          <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
        </p>
        <h1 className="text-2xl font-rubik font-bold text-foreground">Stock</h1>
        <p className="mt-1 text-sm font-rubik text-foreground/40">
          Produits actifs et brouillons, du stock le plus faible au plus élevé
        </p>
      </div>

      {result.error && <ShopSetupNotice />}

      <div className="grid grid-cols-2 gap-3 max-w-md">
        <StatCard label="Ruptures (actifs)"     value={Math.max(stats.outOfStock, 0)} />
        <StatCard label="Stock faible (actifs)" value={Math.max(stats.lowStock, 0)} />
      </div>

      <FilterBar
        searchPlaceholder="Nom, SKU ou slug…"
        selects={[
          {
            name: 'stock', label: 'Stock', allLabel: 'Stock — tous',
            options: [
              { value: 'out', label: 'Rupture' },
              { value: 'low', label: 'Stock faible' },
              { value: 'in',  label: 'En stock' },
            ],
          },
        ]}
      />

      {result.data.length === 0 ? (
        <div className="py-16 text-center rounded-card border border-white/8">
          <p className="text-sm font-rubik text-foreground/35">Aucun produit à afficher.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-card border border-white/8">
            <table className="w-full text-sm font-rubik">
              <thead>
                <tr className="border-b border-white/8">
                  <th scope="col" className={tableHeadCellClass}>Produit</th>
                  <th scope="col" className={`${tableHeadCellClass} hidden sm:table-cell`}>Statut</th>
                  <th scope="col" className={`${tableHeadCellClass} hidden md:table-cell text-center`}>Seuil</th>
                  <th scope="col" className={tableHeadCellClass}>État</th>
                  <th scope="col" className={`${tableHeadCellClass} text-right`}>{isAdmin ? 'Quantité' : 'Qté'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {result.data.map(p => (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb url={p.thumbnail_url} alt="" className="hidden sm:flex w-10 h-10" />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/boutique/produits/${p.id}`}
                            className="block font-medium text-foreground hover:text-accent transition-colors leading-snug"
                          >
                            {p.name}
                          </Link>
                          {p.sku && <span className="block text-[11px] text-foreground/35 font-mono truncate">{p.sku}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell"><ProductStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 hidden md:table-cell text-center text-foreground/35 tabular-nums">{p.low_stock_threshold}</td>
                    <td className="px-4 py-3"><StockBadge state={p.stock_state} quantity={p.stock_quantity} /></td>
                    <td className="px-4 py-3 text-right">
                      {isAdmin ? (
                        <StockInlineForm productId={p.id} productName={p.name} quantity={p.stock_quantity} />
                      ) : (
                        <span className="tabular-nums text-foreground/70">{p.stock_quantity}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.count}
            baseUrl="/admin/boutique/stock"
            searchParams={params}
          />
        </>
      )}
    </div>
  )
}
