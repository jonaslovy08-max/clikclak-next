/*
  app/admin/(dashboard)/boutique/page.tsx → /admin/boutique

  Vue d'ensemble de la Boutique : compteurs, alertes stock, derniers produits
  modifiés, accès rapides. Distincte du tableau de bord Réparations.
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { SHOP_ENABLED }               from '@/lib/config/features'
import { getShopStats, listShopProducts } from '@/lib/shop/admin/queries'
import { DEFAULT_PRODUCT_FILTERS, formatShopDate } from '@/lib/shop/admin/shared'
import { StatCard }         from '@/components/admin/StatCard'
import { ShopSetupNotice }  from '@/components/admin/shop/ShopSetupNotice'
import { PriceStack, ProductStatusBadge, ProductThumb, StockBadge } from '@/components/admin/shop/ShopBadges'
import { btnPrimaryClass, shopCardClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Boutique' }

const SECTIONS = [
  { href: '/admin/boutique/produits',   label: 'Produits',   sub: 'Créer, modifier, rechercher, archiver' },
  { href: '/admin/boutique/categories', label: 'Catégories', sub: 'Organisation du catalogue' },
  { href: '/admin/boutique/stock',      label: 'Stock',      sub: 'Ruptures et ajustements rapides' },
  { href: '/admin/boutique/promotions', label: 'Promotions', sub: 'Produits à prix promotionnel' },
  { href: '/admin/boutique/commandes',  label: 'Commandes',  sub: 'Disponible à l’activation du paiement' },
]

export default async function BoutiqueOverviewPage() {
  const profile  = await requireAdminProfile()
  const supabase = await createSupabaseServerClient()

  const [stats, recent] = await Promise.all([
    getShopStats(supabase),
    listShopProducts(supabase, { ...DEFAULT_PRODUCT_FILTERS, status: 'all', sort: 'updated' }, 6),
  ])

  const unavailable = stats.active < 0 || recent.error

  return (
    <div className="space-y-8">

      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-rubik font-bold text-foreground">Boutique</h1>
          <p className="mt-1 text-sm font-rubik text-foreground/40">
            Catalogue produits — géré séparément des réparations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={[
            'inline-flex items-center gap-2 px-3 py-1.5 rounded-btn text-xs font-rubik border',
            SHOP_ENABLED
              ? 'text-green-400 bg-green-400/8 border-green-400/20'
              : 'text-foreground/50 bg-white/[0.04] border-white/10',
          ].join(' ')}>
            <span className={`w-1.5 h-1.5 rounded-full ${SHOP_ENABLED ? 'bg-green-400' : 'bg-foreground/30'}`} aria-hidden />
            {SHOP_ENABLED ? 'Boutique publique en ligne' : 'Boutique publique : en construction'}
          </span>
          {profile.role === 'admin' && (
            <Link href="/admin/boutique/produits/nouveau" className={btnPrimaryClass}>
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
                <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              Nouveau produit
            </Link>
          )}
        </div>
      </div>

      {unavailable && <ShopSetupNotice />}

      {/* Catalogue */}
      <section aria-labelledby="shop-catalogue-heading">
        <h2 id="shop-catalogue-heading" className="text-xs font-rubik font-semibold text-foreground/35 uppercase tracking-wider mb-3">
          Catalogue
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Produits actifs" value={Math.max(stats.active, 0)} accent />
          <StatCard label="Brouillons"      value={Math.max(stats.draft, 0)} />
          <StatCard label="Archivés"        value={Math.max(stats.archived, 0)} />
          <StatCard label="Catégories"      value={Math.max(stats.categories, 0)} />
        </div>
      </section>

      {/* Stock & promotions */}
      <section aria-labelledby="shop-stock-heading">
        <h2 id="shop-stock-heading" className="text-xs font-rubik font-semibold text-foreground/35 uppercase tracking-wider mb-3">
          Stock &amp; promotions <span className="normal-case tracking-normal font-normal">(produits actifs)</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { href: '/admin/boutique/stock?stock=out',  label: 'En rupture',   value: stats.outOfStock, tone: stats.outOfStock > 0 ? 'text-red-400' : 'text-foreground' },
            { href: '/admin/boutique/stock?stock=low',  label: 'Stock faible', value: stats.lowStock,   tone: stats.lowStock > 0 ? 'text-amber-400' : 'text-foreground' },
            { href: '/admin/boutique/promotions',       label: 'En promotion', value: stats.onSale,     tone: 'text-accent' },
          ].map(card => (
            <Link
              key={card.href}
              href={card.href}
              className="flex flex-col gap-2 p-5 rounded-card bg-white/[0.04] border border-white/8 hover:bg-white/[0.07] hover:border-white/15 transition-colors duration-220 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <span className="text-xs font-rubik font-medium text-foreground/45 uppercase tracking-wide">{card.label}</span>
              <span className={`text-3xl font-rubik font-bold tabular-nums ${card.tone}`}>{Math.max(card.value, 0)}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">

        {/* Derniers produits modifiés */}
        <section aria-labelledby="shop-recent-heading" className="xl:col-span-2 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h2 id="shop-recent-heading" className="text-xs font-rubik font-semibold text-foreground/35 uppercase tracking-wider">
              Derniers produits modifiés
            </h2>
            <Link href="/admin/boutique/produits" className="text-xs font-rubik text-foreground/45 hover:text-accent transition-colors">
              Tous les produits →
            </Link>
          </div>

          {recent.data.length === 0 ? (
            <div className={`${shopCardClass} py-10 px-4 text-center`}>
              <p className="text-sm font-rubik text-foreground/35">Aucun produit pour le moment.</p>
              {profile.role === 'admin' && !unavailable && (
                <Link href="/admin/boutique/produits/nouveau" className="mt-3 inline-block text-sm font-rubik text-accent hover:underline">
                  Créer le premier produit
                </Link>
              )}
            </div>
          ) : (
            <ul className={`${shopCardClass} divide-y divide-white/5`}>
              {recent.data.map(p => (
                <li key={p.id}>
                  <Link
                    href={`/admin/boutique/produits/${p.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03] transition-colors focus-visible:outline-none focus-visible:bg-white/[0.05]"
                  >
                    <ProductThumb url={p.thumbnail_url} alt="" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-rubik font-medium text-foreground truncate">{p.name}</p>
                      <p className="text-xs font-rubik text-foreground/35 truncate">
                        {p.category_name ?? 'Sans catégorie'} · modifié le {formatShopDate(p.updated_at)}
                      </p>
                    </div>
                    <div className="hidden sm:block"><PriceStack priceCents={p.price_cents} saleCents={p.sale_price_cents} /></div>
                    <div className="hidden md:block"><StockBadge state={p.stock_state} quantity={p.stock_quantity} /></div>
                    <ProductStatusBadge status={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Accès rapides */}
        <section aria-labelledby="shop-nav-heading" className="min-w-0">
          <h2 id="shop-nav-heading" className="text-xs font-rubik font-semibold text-foreground/35 uppercase tracking-wider mb-3">
            Gestion
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
            {SECTIONS.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col gap-1 p-4 rounded-card bg-white/[0.04] border border-white/8 hover:bg-white/[0.07] hover:border-white/15 transition-colors duration-220 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <span className="text-sm font-rubik font-medium text-foreground">{item.label}</span>
                <span className="text-xs font-rubik text-foreground/35">{item.sub}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
