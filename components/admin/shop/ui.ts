/*
  components/admin/shop/ui.ts

  Classes Tailwind partagées par les écrans Boutique (Server + Client Components).
  Reprennent exactement les styles des écrans Réparations existants.
*/

export const shopInputClass = `
  w-full h-9 px-3 rounded-btn
  bg-white/5 border border-white/12
  text-foreground text-sm font-rubik
  placeholder:text-foreground/25
  focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent/50
  disabled:opacity-50 disabled:cursor-not-allowed
  transition-colors duration-220
`

export const shopTextareaClass = `
  w-full px-3 py-2 rounded-btn leading-relaxed
  bg-white/5 border border-white/12
  text-foreground text-sm font-rubik
  placeholder:text-foreground/25
  focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent/50
  disabled:opacity-50 disabled:cursor-not-allowed
  transition-colors duration-220 resize-y
`

export const shopLabelClass = 'block text-xs font-rubik font-medium text-foreground/55 mb-1'

export const shopCardClass = 'rounded-card bg-white/[0.03] border border-white/8'

export const btnPrimaryClass = `
  inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-btn shrink-0
  bg-accent text-primary-foreground
  font-rubik font-semibold text-sm
  hover:bg-accent/90 transition-colors duration-220
  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60
  disabled:opacity-50 disabled:cursor-not-allowed
`

export const btnSecondaryClass = `
  inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-btn shrink-0
  border border-white/15 text-foreground/60
  font-rubik text-sm
  hover:text-foreground hover:bg-white/5 hover:border-white/25
  transition-colors duration-220
  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60
  disabled:opacity-50 disabled:cursor-not-allowed
`

export const btnDangerClass = `
  inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-btn shrink-0
  border border-red-400/30 text-red-400/80
  font-rubik text-sm
  hover:text-red-400 hover:bg-red-400/8 hover:border-red-400/50
  transition-colors duration-220
  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60
  disabled:opacity-50 disabled:cursor-not-allowed
`

export const tableHeadCellClass =
  'px-4 py-3 text-left text-xs font-semibold text-foreground/30 uppercase tracking-wide'
