/*
  app/admin/(dashboard)/boutique/produits/nouveau/page.tsx → /admin/boutique/produits/nouveau

  Création d'un produit. Après enregistrement, redirection vers la fiche
  du produit pour ajouter les images.
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { getShopCategories }          from '@/lib/shop/admin/queries'
import { ProductForm }                from '@/components/admin/shop/ProductForm'

export const metadata: Metadata = { title: 'Nouveau produit' }

export default async function NewShopProductPage() {
  const profile = await requireAdminProfile()

  if (profile.role !== 'admin') {
    return (
      <div className="max-w-md space-y-4">
        <h1 className="text-2xl font-rubik font-bold text-foreground">Nouveau produit</h1>
        <p className="text-sm font-rubik text-foreground/50">
          Votre compte est en lecture seule : la création de produits est réservée au rôle admin.
        </p>
        <Link href="/admin/boutique/produits" className="text-sm font-rubik text-accent hover:underline">
          ← Retour aux produits
        </Link>
      </div>
    )
  }

  const supabase   = await createSupabaseServerClient()
  const categories = await getShopCategories(supabase)

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-rubik text-foreground/35">
          <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
          <span className="mx-1.5" aria-hidden>/</span>
          <Link href="/admin/boutique/produits" className="hover:text-foreground/70 transition-colors">Produits</Link>
        </p>
        <h1 className="text-2xl font-rubik font-bold text-foreground">Nouveau produit</h1>
        <p className="mt-1 text-sm font-rubik text-foreground/40">
          Créé en brouillon par défaut. Les images s’ajoutent après le premier enregistrement.
        </p>
      </div>

      <ProductForm
        mode="create"
        readOnly={false}
        categories={categories.map(c => ({ id: c.id, name: c.name, status: c.status }))}
      />
    </div>
  )
}
