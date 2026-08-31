import type { Metadata } from 'next'
import RepairCatalogUnavailablePage from '@/components/repair/RepairCatalogUnavailablePage'
import { SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Xiaomi Repair Lausanne — ClikClak',
  description: 'Xiaomi smartphone repair in Lausanne: diagnostic and quote on request at ClikClak.',
  robots: { index: false, follow: true },
  alternates: {
    canonical: `${SITE_URL}/en/services/xiaomi-repair`,
    languages: {
      'fr-CH':     `${SITE_URL}/services/reparation-xiaomi`,
      'en-CH':     `${SITE_URL}/en/services/xiaomi-repair`,
      'x-default': `${SITE_URL}/services/reparation-xiaomi`,
    },
  },
}

export default function EnXiaomiRepairPage() {
  return <RepairCatalogUnavailablePage brandName="Xiaomi" locale="en" />
}
