/*
  app/admin/(dashboard)/boutique/categories/page.tsx → /admin/boutique/categories

  Catégories de la Boutique (indépendantes des catégories d'appareils du
  catalogue Réparations). Modales pilotées par l'URL :
    ?mode=create
    ?mode=edit&id=<uuid>
*/

import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requireAdminProfile }        from '@/lib/admin/auth'
import { getShopCategories }          from '@/lib/shop/admin/queries'
import { CategoryStatusBadge }        from '@/components/admin/shop/ShopBadges'
import { CategoryFormModal, CategoryStatusButton } from '@/components/admin/shop/CategoryFormModal'
import { btnPrimaryClass, tableHeadCellClass } from '@/components/admin/shop/ui'

export const metadata: Metadata = { title: 'Catégories boutique' }

const BASE = '/admin/boutique/categories'

export default async function ShopCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  const params     = await searchParams
  const profile    = await requireAdminProfile()
  const isAdmin    = profile.role === 'admin'
  const supabase   = await createSupabaseServerClient()
  const categories = await getShopCategories(supabase)

  const editing = isAdmin && params.mode === 'edit' && params.id
    ? categories.find(c => c.id === params.id) ?? null
    : null

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-rubik text-foreground/35">
              <Link href="/admin/boutique" className="hover:text-foreground/70 transition-colors">Boutique</Link>
            </p>
            <h1 className="text-2xl font-rubik font-bold text-foreground">Catégories</h1>
            <p className="mt-1 text-sm font-rubik text-foreground/40">
              {categories.length} catégorie{categories.length > 1 ? 's' : ''} · indépendantes du catalogue réparations
            </p>
          </div>
          {isAdmin && (
            <Link href={`${BASE}?mode=create`} className={btnPrimaryClass}>
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
                <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              Nouvelle catégorie
            </Link>
          )}
        </div>

        {categories.length === 0 ? (
          <div className="py-16 text-center rounded-card border border-white/8">
            <p className="text-sm font-rubik text-foreground/35">Aucune catégorie.</p>
          </div>
        ) : (
          <>
            {/* Table desktop */}
            <div className="hidden md:block overflow-x-auto rounded-card border border-white/8">
              <table className="w-full text-sm font-rubik">
                <thead>
                  <tr className="border-b border-white/8">
                    <th scope="col" className={tableHeadCellClass}>Nom</th>
                    <th scope="col" className={tableHeadCellClass}>Slug</th>
                    <th scope="col" className={`${tableHeadCellClass} text-center`}>Produits</th>
                    <th scope="col" className={`${tableHeadCellClass} text-center`}>Ordre</th>
                    <th scope="col" className={tableHeadCellClass}>Statut</th>
                    {isAdmin && <th scope="col" className={`${tableHeadCellClass} text-right`}><span className="sr-only">Actions</span></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {categories.map(c => (
                    <tr key={c.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-medium text-foreground">{c.name}</span>
                        {c.description && (
                          <span className="block text-[11px] text-foreground/35 truncate max-w-[320px]">{c.description}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <code className="text-xs text-accent/70 bg-accent/5 px-1.5 py-0.5 rounded">{c.slug}</code>
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums">
                        <Link
                          href={`/admin/boutique/produits?category=${c.id}`}
                          className="text-foreground/70 hover:text-accent transition-colors"
                          title={`${c.activeProductCount} actif(s) sur ${c.productCount}`}
                        >
                          {c.activeProductCount}<span className="text-foreground/30"> / {c.productCount}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-center text-foreground/35 tabular-nums">{c.sort_order}</td>
                      <td className="px-4 py-3"><CategoryStatusBadge status={c.status} /></td>
                      {isAdmin && (
                        <td className="px-4 py-3">
                          <div className="flex items-start justify-end gap-1">
                            <Link
                              href={`${BASE}?mode=edit&id=${c.id}`}
                              className="px-3 py-1.5 text-xs rounded-btn font-rubik text-foreground/55 hover:text-foreground hover:bg-white/8 transition-colors"
                            >
                              Modifier
                            </Link>
                            <CategoryStatusButton categoryId={c.id} status={c.status} />
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cartes mobile */}
            <ul className="md:hidden space-y-3">
              {categories.map(c => (
                <li key={c.id} className="rounded-card border border-white/8 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-rubik font-medium text-foreground text-sm">{c.name}</p>
                      <code className="text-[11px] text-accent/70">{c.slug}</code>
                    </div>
                    <CategoryStatusBadge status={c.status} />
                  </div>
                  <p className="mt-2 text-xs font-rubik text-foreground/40">
                    {c.activeProductCount} produit{c.activeProductCount > 1 ? 's' : ''} actif{c.activeProductCount > 1 ? 's' : ''} sur {c.productCount} · ordre {c.sort_order}
                  </p>
                  {isAdmin && (
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <Link
                        href={`${BASE}?mode=edit&id=${c.id}`}
                        className="h-9 px-4 rounded-btn text-sm font-rubik font-medium text-foreground/60 hover:text-foreground border border-white/10 hover:border-white/20 hover:bg-white/5 leading-[36px] transition-colors"
                      >
                        Modifier
                      </Link>
                      <CategoryStatusButton categoryId={c.id} status={c.status} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {isAdmin && params.mode === 'create' && (
        <CategoryFormModal mode="create" closeHref={BASE} />
      )}
      {editing && (
        <CategoryFormModal key={editing.id} mode="edit" category={editing} closeHref={BASE} />
      )}
    </>
  )
}
