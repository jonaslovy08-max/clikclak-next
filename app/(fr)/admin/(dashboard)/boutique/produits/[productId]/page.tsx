/*
  app/admin/(dashboard)/boutique/produits/[productId]/page.tsx
  → /admin/boutique/produits/<uuid>

  Fiche produit : statut (publier / archiver / restaurer), images, formulaire.
  URL par identifiant (et non par slug) : le slug reste modifiable.
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { getShopCategories, getShopProductById } from '@/lib/shop/admin/queries'
import { formatShopDate }             from '@/lib/shop/admin/shared'
import { ProductForm }                from '@/components/admin/shop/ProductForm'
import { ProductImagesManager }       from '@/components/admin/shop/ProductImagesManager'
import { ProductStatusActions }       from '@/components/admin/shop/ProductStatusActions'
import { ProductStatusBadge, StockBadge } from '@/components/admin/shop/ShopBadges'

export const metadata: Metadata = { title: 'Produit' }

export default async function ShopProductPage({
  params,
  searchParams,
}: {
  params:       Promise<{ productId: string }>
  searchParams: Promise<Record<string, string>>
}) {
  const { productId } = await params
  const query         = await searchParams
  const profile       = await requireAdminProfile()
  const isAdmin       = profile.role === 'admin'
  const supabase      = await createSupabaseServerClient()

  const [product, categories] = await Promise.all([
    getShopProductById(supabase, productId),
    getShopCategories(supabase),
  ])

  if (!product) notFound()

  return (
    <div className="space-y-6">

      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-rubik text-foreground/35">
            <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
            <span className="mx-1.5" aria-hidden>/</span>
            <Link href="/admin/boutique/produits" className="hover:text-foreground/70 transition-colors">Produits</Link>
          </p>
          <h1 className="text-2xl font-rubik font-bold text-foreground break-words">{product.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <ProductStatusBadge status={product.status} />
            <StockBadge state={product.stock_state} quantity={product.stock_quantity} />
            <span className="text-xs font-rubik text-foreground/30">
              Créé le {formatShopDate(product.created_at)} · modifié le {formatShopDate(product.updated_at)}
              {product.published_at ? ` · publié le ${formatShopDate(product.published_at)}` : ''}
            </span>
          </div>
        </div>

        {isAdmin ? (
          <ProductStatusActions productId={product.id} status={product.status} updatedAt={product.updated_at} />
        ) : (
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-btn text-xs font-rubik text-amber-400 bg-amber-400/8 border border-amber-400/20">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden />
            Lecture seule
          </span>
        )}
      </div>

      {query.created === '1' && (
        <div role="status" className="flex items-start gap-3 p-4 rounded-card bg-green-400/[0.06] border border-green-400/20">
          <span className="w-1.5 h-1.5 mt-1.5 rounded-full bg-green-400 shrink-0" aria-hidden />
          <p className="text-sm font-rubik text-foreground/70">
            Produit créé. Ajoutez maintenant ses images ci-dessous.
          </p>
        </div>
      )}

      <ProductImagesManager
        key={product.images.map(i => i.id).join(',')}
        productId={product.id}
        productName={product.name}
        images={product.images}
        readOnly={!isAdmin}
      />

      <ProductForm
        key={product.id}
        mode="edit"
        readOnly={!isAdmin}
        product={product}
        categories={categories.map(c => ({ id: c.id, name: c.name, status: c.status }))}
      />
    </div>
  )
}
