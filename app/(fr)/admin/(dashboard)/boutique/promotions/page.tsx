/*
  app/admin/(dashboard)/boutique/promotions/page.tsx → /admin/boutique/promotions

  Produits (non archivés) disposant d'un prix promotionnel.
  Le prix promo se définit dans la fiche produit ; codes promo et promotions
  planifiées : à venir.
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { listShopProducts }           from '@/lib/shop/admin/queries'
import { DEFAULT_PRODUCT_FILTERS, discountPercent, formatChf } from '@/lib/shop/admin/shared'
import { ShopSetupNotice } from '@/components/admin/shop/ShopSetupNotice'
import { ProductStatusBadge, ProductThumb } from '@/components/admin/shop/ShopBadges'
import { shopCardClass, tableHeadCellClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Promotions' }

export default async function ShopPromotionsPage() {
  const profile  = await requireAdminProfile()
  const isAdmin  = profile.role === 'admin'
  const supabase = await createSupabaseServerClient()

  const result = await listShopProducts(
    supabase,
    { ...DEFAULT_PRODUCT_FILTERS, onSale: true, sort: 'updated' },
    200,
  )

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-rubik text-foreground/35">
          <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
        </p>
        <h1 className="text-2xl font-rubik font-bold text-foreground">Promotions</h1>
        <p className="mt-1 text-sm font-rubik text-foreground/40">
          {result.count} produit{result.count > 1 ? 's' : ''} à prix promotionnel (hors archivés)
        </p>
      </div>

      {result.error && <ShopSetupNotice />}

      <div className={`${shopCardClass} p-4 flex items-start gap-3`}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 mt-0.5 text-accent/70">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm0 4v4m0 2h.01" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <p className="text-xs font-rubik text-foreground/50">
          Pour mettre un produit en promotion, renseignez son <strong className="text-foreground/70">prix promotionnel</strong> dans
          la fiche produit ; videz le champ pour y mettre fin. Les codes promo et promotions planifiées seront ajoutés ultérieurement.
        </p>
      </div>

      {result.data.length === 0 ? (
        <div className="py-16 text-center rounded-card border border-white/8">
          <p className="text-sm font-rubik text-foreground/35">Aucun produit en promotion.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card border border-white/8">
          <table className="w-full text-sm font-rubik">
            <thead>
              <tr className="border-b border-white/8">
                <th scope="col" className={tableHeadCellClass}>Produit</th>
                <th scope="col" className={`${tableHeadCellClass} hidden sm:table-cell`}>Prix normal</th>
                <th scope="col" className={tableHeadCellClass}>Prix promo</th>
                <th scope="col" className={`${tableHeadCellClass} text-center`}>Remise</th>
                <th scope="col" className={`${tableHeadCellClass} hidden md:table-cell`}>Statut</th>
                <th scope="col" className={`${tableHeadCellClass} text-right`}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {result.data.map(p => {
                const sale = p.sale_price_cents ?? p.price_cents
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb url={p.thumbnail_url} alt="" className="hidden sm:flex w-10 h-10" />
                        <span className="font-medium text-foreground leading-snug">{p.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-foreground/40 line-through tabular-nums whitespace-nowrap">
                      {formatChf(p.price_cents)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-accent tabular-nums whitespace-nowrap">{formatChf(sale)}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex px-2 py-0.5 rounded-badge text-xs font-medium border text-accent bg-accent/10 border-accent/20 tabular-nums">
                        −{discountPercent(p.price_cents, sale)} %
                      </span>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell"><ProductStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/boutique/produits/${p.id}`}
                        className="px-3 py-1.5 text-xs rounded-btn font-rubik text-foreground/55 hover:text-foreground hover:bg-white/8 transition-colors"
                      >
                        {isAdmin ? 'Modifier' : 'Voir'}
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
