import Link from 'next/link'

import ContactPopover from '@/components/home/ContactPopover'
import SiteFooter from '@/components/home/SiteFooter'
import Header from '@/components/layout/Header'
import SectionPinning from '@/components/ui/SectionPinning'

type Props = {
  brandName: string
  locale?: 'fr' | 'en'
}

export default function RepairCatalogUnavailablePage({
  brandName,
  locale = 'fr',
}: Props) {
  const isEnglish = locale === 'en'
  const copy = isEnglish
    ? {
        description: `Online pricing for ${brandName} is being updated. Contact us for a diagnostic and a tailored quote.`,
        allRepairsHref: '/en/services/smartphone-repair',
        allRepairsLabel: 'All smartphone repairs',
      }
    : {
        description: `Les tarifs en ligne pour ${brandName} sont en cours de mise à jour. Contactez-nous pour un diagnostic et un devis adapté.`,
        allRepairsHref: '/reparation-smartphone-express',
        allRepairsLabel: 'Toutes les réparations smartphone',
      }

  return (
    <>
      <Header locale={locale} />
      <main>
        <section className="px-6 md:px-14 lg:px-20 py-16 border-t border-white/10">
          <div className="w-full max-w-6xl mx-auto flex flex-col gap-8">
            <h1 className="text-[1.75rem] md:text-[2.25rem] font-light leading-tight">
              {isEnglish ? (
                <>
                  {brandName} <span className="text-accent">repair</span>
                </>
              ) : (
                <>
                  Réparation <span className="text-accent">{brandName}</span>
                </>
              )}
            </h1>
            <p className="font-light" style={{ color: 'rgba(242,242,242,0.65)', fontSize: 'clamp(15px, 1.5vw, 19px)' }}>
              {copy.description}
            </p>
            <div className="flex flex-wrap gap-4">
              <ContactPopover locale={locale} />
              <Link href={copy.allRepairsHref} className="text-sm font-light" style={{ color: 'rgba(242,242,242,0.5)' }}>
                &larr; {copy.allRepairsLabel}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} />
      <SectionPinning />
    </>
  )
}
