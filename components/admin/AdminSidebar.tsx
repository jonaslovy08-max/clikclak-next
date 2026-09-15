'use client'
/*
  components/admin/AdminSidebar.tsx

  Sidebar de navigation admin.
  Fixe sur desktop, drawer sur mobile.

  Navigation groupée par sections :
    (général)      Tableau de bord
    RÉPARATIONS    Marques, Modèles, Types de réparation, Réparations
    BOUTIQUE       Vue d'ensemble, Produits, Catégories, Commandes, Stock, Promotions
    COMMUNICATION  Instagram

  Le rôle instagram_reviewer ne voit que la section Communication > Instagram.
*/

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { AdminSignOutButton } from './AdminSignOutButton'
import type { AdminProfile } from '@/lib/admin/types'

interface NavItem {
  href:   string
  label:  string
  icon:   React.ReactNode
  /** Actif uniquement sur l'URL exacte (pages "racine" de section) */
  exact?: boolean
}

interface NavSection {
  id:     string
  title?: string
  items:  NavItem[]
}

function NavIcon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <path d={d} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const INSTAGRAM_HREF = '/admin/integrations/instagram'

const NAV_SECTIONS: NavSection[] = [
  {
    id: 'general',
    items: [
      {
        href:  '/admin',
        label: 'Tableau de bord',
        exact: true,
        icon:  <NavIcon d="M2 2h5.5v5.5H2zM2 10.5h5.5V16H2zM10.5 2H16v5.5h-5.5zM10.5 10.5H16V16h-5.5z" />,
      },
    ],
  },
  {
    id: 'reparations',
    title: 'Réparations',
    items: [
      {
        href:  '/admin/marques',
        label: 'Marques',
        icon:  <NavIcon d="M9 1.5L2 5v8l7 3.5L16 13V5L9 1.5zM9 1.5V9M2 5l7 4M16 5l-7 4" />,
      },
      {
        href:  '/admin/modeles',
        label: 'Modèles',
        icon:  <NavIcon d="M3 4.5h12M3 9h12M3 13.5h7" />,
      },
      {
        href:  '/admin/types-reparation',
        label: 'Types de réparation',
        icon:  <NavIcon d="M9 2v14M5 6l4-4 4 4M5 12l4 4 4-4" />,
      },
      {
        href:  '/admin/reparations',
        label: 'Réparations',
        icon:  <NavIcon d="M2 4h14v10H2zM5 4V2M13 4V2M2 8h14" />,
      },
    ],
  },
  {
    id: 'boutique',
    title: 'Boutique',
    items: [
      {
        href:  '/admin/boutique',
        label: 'Vue d’ensemble',
        exact: true,
        icon:  <NavIcon d="M2.5 15.5h13M4.5 12.5v3M8 8.5v7M11.5 10.5v5M15 5.5v10" />,
      },
      {
        href:  '/admin/boutique/produits',
        label: 'Produits',
        icon:  <NavIcon d="M3.5 6h11l-1 10h-9l-1-10zM6.5 6V4.5a2.5 2.5 0 0 1 5 0V6" />,
      },
      {
        href:  '/admin/boutique/categories',
        label: 'Catégories',
        icon:  <NavIcon d="M2 5a1 1 0 0 1 1-1h4l2 2h6a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5z" />,
      },
      {
        href:  '/admin/boutique/commandes',
        label: 'Commandes',
        icon:  <NavIcon d="M4 2h10v14l-2.5-1.5L9 16l-2.5-1.5L4 16V2zM7 6h4M7 9h4" />,
      },
      {
        href:  '/admin/boutique/stock',
        label: 'Stock',
        icon:  <NavIcon d="M2 16V7l7-5 7 5v9M5.5 16v-5h7v5M5.5 13.5h7" />,
      },
      {
        href:  '/admin/boutique/promotions',
        label: 'Promotions',
        icon:  <NavIcon d="M14 4L4 14M5.5 7a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM12.5 14a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />,
      },
    ],
  },
  {
    id: 'communication',
    title: 'Communication',
    items: [
      {
        href:  INSTAGRAM_HREF,
        label: 'Instagram',
        icon:  <NavIcon d="M12 2H6C3.8 2 2 3.8 2 6v6c0 2.2 1.8 4 4 4h6c2.2 0 4-1.8 4-4V6c0-2.2-1.8-4-4-4zm-3 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm3.7-7.2a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6z" />,
      },
    ],
  },
]

/** instagram_reviewer : uniquement le lien Instagram (sections vides retirées) */
function sectionsForRole(role: AdminProfile['role']): NavSection[] {
  if (role !== 'instagram_reviewer') return NAV_SECTIONS
  return NAV_SECTIONS
    .map(section => ({ ...section, items: section.items.filter(item => item.href === INSTAGRAM_HREF) }))
    .filter(section => section.items.length > 0)
}

interface Props {
  profile: AdminProfile
}

export function AdminSidebar({ profile }: Props) {
  const sections = sectionsForRole(profile.role)
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)

  function isActive(item: NavItem): boolean {
    if (item.exact) return pathname === item.href
    return pathname === item.href || pathname.startsWith(`${item.href}/`)
  }

  const sidebarContent = (
    <div className="flex flex-col h-full py-6">

      {/* Logo */}
      <div className="px-4 mb-8">
        <Link href="/admin" className="flex items-center gap-2" onClick={() => setMobileOpen(false)}>
          <span className="text-accent font-rubik font-bold text-lg tracking-tight">ClikClak</span>
          <span className="text-foreground/30 font-rubik text-xs font-medium uppercase tracking-widest">Admin</span>
        </Link>
      </div>

      {/* Navigation — défilable si la hauteur d'écran est réduite */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-2 pb-4" aria-label="Navigation admin">
        {sections.map((section, index) => {
          const sectionActive = section.items.some(isActive)
          const headingId     = `admin-nav-${section.id}`
          return (
            <div
              key={section.id}
              className={index > 0 ? 'mt-5' : undefined}
              role={section.title ? 'group' : undefined}
              aria-labelledby={section.title ? headingId : undefined}
            >
              {section.title && (
                <div className="flex items-center gap-2 px-3 mb-1.5">
                  <span
                    id={headingId}
                    className={[
                      'text-[10px] font-rubik font-semibold uppercase tracking-[0.16em]',
                      'transition-colors duration-220',
                      sectionActive ? 'text-accent/80' : 'text-foreground/30',
                    ].join(' ')}
                  >
                    {section.title}
                  </span>
                  <span className="flex-1 h-px bg-white/8" aria-hidden />
                </div>
              )}

              <div className="space-y-0.5">
                {section.items.map(item => {
                  const active = isActive(item)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={[
                        'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-rubik',
                        'transition-colors duration-220',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                        active
                          ? 'text-accent bg-accent/10 border-l-2 border-accent font-medium'
                          : 'text-foreground/55 hover:text-foreground hover:bg-white/5 border-l-2 border-transparent',
                      ].join(' ')}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {item.label}
                    </Link>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>

      {/* Badge lecture seule — editor uniquement */}
      {profile.role === 'editor' && (
        <div className="px-4 mb-4">
          <div className="flex items-center gap-2 px-3 py-2 rounded-btn bg-white/4 border border-white/8">
            <span className="w-1.5 h-1.5 rounded-full bg-foreground/25 shrink-0" aria-hidden />
            <span className="text-xs font-rubik text-foreground/40">Lecture seule</span>
          </div>
        </div>
      )}

      {/* Profil + déconnexion */}
      <div className="px-2 border-t border-white/8 pt-4 space-y-1">
        <div className="px-3 py-2">
          <p className="text-xs font-rubik text-foreground/35 truncate">{profile.email}</p>
          <span className={[
            'inline-block mt-1 px-1.5 py-0.5 rounded-badge text-[10px] font-rubik font-medium uppercase tracking-wide',
            profile.role === 'admin'
              ? 'bg-accent/15 text-accent'
              : 'bg-white/10 text-foreground/50',
          ].join(' ')}>
            {profile.role}
          </span>
        </div>
        <AdminSignOutButton />
      </div>

    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-60 bg-[#111111] border-r border-white/8 z-40"
        aria-label="Barre de navigation admin"
      >
        {sidebarContent}
      </aside>

      {/* Mobile — bouton burger */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-50 flex items-center h-14 px-4 bg-[#111111] border-b border-white/8">
        <button
          onClick={() => setMobileOpen(prev => !prev)}
          className="p-2 rounded-btn text-foreground/60 hover:text-foreground hover:bg-white/5 transition-colors"
          aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={mobileOpen}
          aria-controls="mobile-sidebar"
        >
          {mobileOpen ? (
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
              <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          )}
        </button>
        <Link href="/admin" className="flex items-center gap-2 ml-3">
          <span className="text-accent font-rubik font-bold text-base tracking-tight">ClikClak</span>
          <span className="text-foreground/30 font-rubik text-xs font-medium uppercase tracking-widest">Admin</span>
        </Link>
      </div>

      {/* Mobile — drawer (sous la top bar h-14 pour garder le bouton de fermeture accessible) */}
      {mobileOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside
            id="mobile-sidebar"
            className="lg:hidden fixed top-14 bottom-0 left-0 w-72 max-w-[85vw] bg-[#111111] border-r border-white/8 z-50"
          >
            {sidebarContent}
          </aside>
        </>
      )}
    </>
  )
}
