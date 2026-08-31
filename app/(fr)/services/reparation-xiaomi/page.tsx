import type { Metadata } from 'next'
import RepairCatalogUnavailablePage from '@/components/repair/RepairCatalogUnavailablePage'
import { SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Réparation Xiaomi Lausanne — Clik Clak Repair',
  description: 'Réparation smartphone Xiaomi à Lausanne. Service express, pièces de qualité, technicien certifié.',
  robots: { index: false, follow: true },
  alternates: {
    canonical: `${SITE_URL}/services/reparation-xiaomi`,
  },
  openGraph: {
    title: 'Réparation Xiaomi Lausanne — Clik Clak Repair',
    url: `${SITE_URL}/services/reparation-xiaomi`,
    locale: 'fr_CH',
    type: 'website',
  },
}

export default function ReparationXiaomiPage() {
  return <RepairCatalogUnavailablePage brandName="Xiaomi" />
}
