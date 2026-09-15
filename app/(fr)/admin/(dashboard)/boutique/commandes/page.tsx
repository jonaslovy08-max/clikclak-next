/*
  app/admin/(dashboard)/boutique/commandes/page.tsx → /admin/boutique/commandes

  Emplacement réservé : les commandes seront gérées ici lorsque le paiement
  en ligne de la boutique sera activé (tables de commandes à créer à ce moment).
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { requireAdminProfile } from '@/lib/admin/auth'
import { shopCardClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Commandes' }

export default async function ShopOrdersPage() {
  await requireAdminProfile()

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-rubik text-foreground/35">
          <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
        </p>
        <h1 className="text-2xl font-rubik font-bold text-foreground">Commandes</h1>
        <p className="mt-1 text-sm font-rubik text-foreground/40">Suivi des commandes de la boutique en ligne</p>
      </div>

      <div className={`${shopCardClass} flex flex-col items-center justify-center py-16 px-6 text-center`}>
        <svg width="40" height="40" viewBox="0 0 18 18" fill="none" className="mb-4 text-foreground/15" aria-hidden>
          <path d="M4 2h10v14l-2.5-1.5L9 16l-2.5-1.5L4 16V2zM7 6h4M7 9h4" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p className="text-sm font-rubik font-medium text-foreground/70">Aucune commande pour le moment</p>
        <p className="mt-1 max-w-md text-xs font-rubik text-foreground/40">
          Les commandes apparaîtront ici lorsque la boutique publique et le paiement en ligne seront activés.
          La gestion des produits, du stock et des promotions est déjà disponible.
        </p>
        <Link href="/admin/boutique/produits" className="mt-4 text-sm font-rubik text-accent hover:underline">
          Gérer les produits →
        </Link>
      </div>
    </div>
  )
}
