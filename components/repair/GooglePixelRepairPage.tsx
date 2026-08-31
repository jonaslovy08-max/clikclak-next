import { unstable_noStore as noStore } from 'next/cache'

import RecentShopProducts from '@/components/shop/RecentShopProducts'
import RepairCatalogUnavailablePage from '@/components/repair/RepairCatalogUnavailablePage'
import RepairPricingPage from '@/components/repair/RepairPricingPage'
import CrawlableModelIndex from '@/components/repair/CrawlableModelIndex'
import RepairBreadcrumbJsonLd from '@/components/seo/RepairBreadcrumbJsonLd'
import { adaptPublicRepairBrand } from '@/lib/repair/publicBrandAdapter'
import { getPublicRepairBrand } from '@/lib/repair/publicCatalog'

type Props = {
  locale?: 'fr' | 'en'
}

export default async function GooglePixelRepairPage({
  locale = 'fr',
}: Props) {
  noStore()

  const brand = await getPublicRepairBrand('google')

  if (!brand) return <RepairCatalogUnavailablePage brandName="Google Pixel" locale={locale} />

  const data = adaptPublicRepairBrand(brand, { locale })

  if (data.families.length === 0) {
    return <RepairCatalogUnavailablePage brandName={brand.name} locale={locale} />
  }

  return (
    <>
      <RepairBreadcrumbJsonLd
        locale={locale}
        brandName={brand.name}
        brandPath={brand.public_base_path ?? ''}
      />
      <RepairPricingPage
        data={data}
        bottomSlot={
          <CrawlableModelIndex
            brandName={brand.name}
            families={brand.families}
            basePath={brand.public_base_path ?? ''}
            locale={locale}
          />
        }
      />
      <RecentShopProducts />
    </>
  )
}
