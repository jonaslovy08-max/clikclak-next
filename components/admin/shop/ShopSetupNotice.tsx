/*
  components/admin/shop/ShopSetupNotice.tsx

  Bandeau affiché quand les tables Boutique ne répondent pas
  (migrations 016/017 non appliquées ou erreur Supabase).
*/

export function ShopSetupNotice() {
  return (
    <div role="alert" className="flex items-start gap-3 p-4 rounded-card bg-amber-400/[0.06] border border-amber-400/20">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 mt-0.5 text-amber-400">
        <path d="M8 1.5l6.5 12H1.5L8 1.5zM8 6v3.5M8 11.5h.01" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div>
        <p className="text-sm font-rubik font-medium text-amber-400">Données Boutique indisponibles</p>
        <p className="text-xs font-rubik text-foreground/50 mt-0.5">
          Les tables de la boutique ne répondent pas. Vérifiez que les migrations
          <code className="mx-1 text-accent/70">016_shop_catalog.sql</code> et
          <code className="mx-1 text-accent/70">017_shop_product_images_storage.sql</code>
          ont été appliquées dans Supabase.
        </p>
      </div>
    </div>
  )
}
