/*
  components/admin/shop/ShopBadges.tsx

  Petits éléments d'affichage Boutique (badges, prix, vignette).
  Sans hook : utilisables dans les Server et Client Components.
*/

import { discountPercent, formatChf } from '@/lib/shop/admin/shared'

const BADGE = 'inline-flex items-center px-2 py-0.5 rounded-badge text-xs font-rubik font-medium border whitespace-nowrap'

const PRODUCT_STATUS: Record<string, { label: string; cls: string }> = {
  active:   { label: 'Actif',     cls: 'text-green-400 bg-green-400/10 border-green-400/20' },
  draft:    { label: 'Brouillon', cls: 'text-sky-400 bg-sky-400/10 border-sky-400/20' },
  archived: { label: 'Archivé',   cls: 'text-foreground/35 bg-white/5 border-white/10' },
}

export const PRODUCT_STATUS_LABEL: Record<string, string> = {
  active: 'Actif', draft: 'Brouillon', archived: 'Archivé',
}

export function ProductStatusBadge({ status }: { status: string }) {
  const s = PRODUCT_STATUS[status] ?? { label: status, cls: 'text-foreground/40 bg-white/5 border-white/8' }
  return <span className={`${BADGE} ${s.cls}`}>{s.label}</span>
}

export function CategoryStatusBadge({ status }: { status: string }) {
  return status === 'active'
    ? <span className={`${BADGE} text-green-400 bg-green-400/10 border-green-400/20`}>Active</span>
    : <span className={`${BADGE} text-foreground/35 bg-white/5 border-white/10`}>Archivée</span>
}

export function StockBadge({ state, quantity }: { state: string; quantity: number }) {
  if (state === 'out') {
    return <span className={`${BADGE} text-red-400 bg-red-400/10 border-red-400/20`}>Rupture</span>
  }
  if (state === 'low') {
    return <span className={`${BADGE} text-amber-400 bg-amber-400/10 border-amber-400/20 tabular-nums`}>Faible · {quantity}</span>
  }
  return <span className={`${BADGE} text-foreground/60 bg-white/5 border-white/10 tabular-nums`}>{quantity} en stock</span>
}

export function PriceStack({ priceCents, saleCents }: { priceCents: number; saleCents: number | null }) {
  if (saleCents === null) {
    return <span className="font-rubik text-sm text-foreground tabular-nums whitespace-nowrap">{formatChf(priceCents)}</span>
  }
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="font-rubik text-sm font-semibold text-accent tabular-nums whitespace-nowrap">
        {formatChf(saleCents)}
        <span className="ml-1.5 text-[10px] font-medium text-accent/70">−{discountPercent(priceCents, saleCents)} %</span>
      </span>
      <span className="font-rubik text-[11px] text-foreground/35 line-through tabular-nums whitespace-nowrap">
        {formatChf(priceCents)}
      </span>
    </span>
  )
}

export function ProductThumb({
  url,
  alt,
  className = 'w-10 h-10',
}: {
  url:        string | null
  alt:        string
  className?: string
}) {
  return (
    <div className={`${className} shrink-0 rounded-btn bg-white/[0.06] border border-white/8 overflow-hidden flex items-center justify-center`}>
      {url ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={url} alt={alt} loading="lazy" decoding="async" className="w-full h-full object-contain" />
      ) : (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="text-foreground/20">
          <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M1.5 11l3.5-3.5 3 3 2-2 4.5 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  )
}
