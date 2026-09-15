/**
 * scripts/test-shop-admin.ts
 *
 * Tests de la gestion Boutique (admin) — sans réseau.
 * Exécuter : npm run test:shop-admin
 *
 * Couverture :
 *  1. Helpers purs (slug, prix CHF, recherche, chemins d'images, filtres URL)
 *  2. Schémas Zod produits / catégories / images / stock
 *  3. Traduction des erreurs PostgreSQL
 *  4. Navigation admin par rôle (instagram_reviewer exclu de la Boutique)
 *  5. Contrôles statiques de sécurité :
 *     - aucune utilisation de la Secret key dans le code Boutique ;
 *     - chaque page Boutique appelle requireAdminProfile() ;
 *     - chaque Server Action exige le rôle admin ;
 *     - migrations : RLS activé, lecture publique limitée aux lignes actives,
 *       aucune écriture anon, colonnes internes non exposées.
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  slugify,
  formatChf,
  centsToChfInput,
  discountPercent,
  sanitizeSearch,
  isValidShopImagePath,
  parseProductListParams,
  parseChfToCents,
  createShopProductSchema,
  updateShopProductSchema,
  createShopCategorySchema,
  shopProductStockSchema,
  registerShopImageSchema,
  productInputToRow,
  SHOP_PRODUCT_PUBLIC_COLUMNS,
  SHOP_PRODUCT_PRIVATE_COLUMNS,
} from "../lib/shop/admin/validation";
import { mapShopDbError } from "../lib/shop/admin/errors";
import { getVisibleAdminNavHrefs } from "../lib/meta/instagram/accessControl";

/* ── Runner ────────────────────────────────────────────────────────── */

const C = {
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red:   (s: string) => `\x1b[31m${s}\x1b[0m`,
  bold:  (s: string) => `\x1b[1m${s}\x1b[0m`,
};

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ${C.green("✓")} ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ${C.red("✗")} ${name}`);
    console.log(`    ${err instanceof Error ? err.message : String(err)}`);
  }
}

const ROOT = join(__dirname, "..");
const PRODUCT_ID = "3f1c2b1a-8d4e-4c7a-9b2f-1a2b3c4d5e6f";
const OTHER_ID   = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const IMAGE_UUID = "0b7e5c1d-2f3a-4b5c-8d9e-0f1a2b3c4d5e";

function baseProduct(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    name: "iPhone 13 128 Go reconditionné",
    slug: "iphone-13-128-go-reconditionne",
    short_description: "Grade A, batterie 90 %",
    description: "",
    category_id: "",
    price_chf: "449.90",
    sale_price_chf: "",
    sku: "ip13-128-blk",
    stock_quantity: "3",
    low_stock_threshold: "",
    status: "draft",
    sort_order: "10",
    seo_title: "",
    seo_description: "",
    ...overrides,
  };
}

/* ── 1. Helpers purs ───────────────────────────────────────────────── */

console.log(C.bold("\nHelpers"));

test("slugify — accents, tirets, espaces", () => {
  assert.equal(slugify("Écran iPhone 13 — Qualité OLED"), "ecran-iphone-13-qualite-oled");
  assert.equal(slugify("Cœur & Âme !!"), "coeur-et-ame");
  assert.equal(slugify("   "), "");
  assert.ok(slugify("a".repeat(300)).length <= 120);
});

test("formatChf — format suisse", () => {
  assert.equal(formatChf(129900), "CHF 1’299.–");
  assert.equal(formatChf(4990), "CHF 49.90");
  assert.equal(formatChf(5), "CHF 0.05");
});

test("centsToChfInput", () => {
  assert.equal(centsToChfInput(12990), "129.90");
  assert.equal(centsToChfInput(12900), "129");
  assert.equal(centsToChfInput(null), "");
});

test("parseChfToCents — formats acceptés et refusés", () => {
  assert.equal(parseChfToCents("129"), 12900);
  assert.equal(parseChfToCents("129.9"), 12990);
  assert.equal(parseChfToCents("129,90"), 12990);
  assert.equal(parseChfToCents("1'299.50"), 129950);
  assert.equal(parseChfToCents(""), null);
  assert.equal(parseChfToCents("12.345"), "invalid");
  assert.equal(parseChfToCents("-5"), "invalid");
  assert.equal(parseChfToCents("1e3"), "invalid");
  assert.equal(parseChfToCents("100001"), "too_high");
});

test("discountPercent", () => {
  assert.equal(discountPercent(10000, 8500), 15);
  assert.equal(discountPercent(10000, 10000), 0);
});

test("sanitizeSearch — caractères réservés PostgREST supprimés", () => {
  assert.equal(sanitizeSearch('iphone,(13)*"%'), "iphone 13");
  assert.equal(sanitizeSearch("name.ilike.x:y"), "name.ilike.x y");
  assert.ok(sanitizeSearch("x".repeat(200)).length <= 80);
});

test("isValidShopImagePath — chemin rattaché au produit", () => {
  assert.ok(isValidShopImagePath(PRODUCT_ID, `products/${PRODUCT_ID}/${IMAGE_UUID}.webp`));
  assert.ok(!isValidShopImagePath(PRODUCT_ID, `products/${OTHER_ID}/${IMAGE_UUID}.webp`));
  assert.ok(!isValidShopImagePath(PRODUCT_ID, `products/${PRODUCT_ID}/../${IMAGE_UUID}.webp`));
  assert.ok(!isValidShopImagePath(PRODUCT_ID, `products/${PRODUCT_ID}/${IMAGE_UUID}.svg`));
  assert.ok(!isValidShopImagePath("pas-un-uuid", `products/pas-un-uuid/${IMAGE_UUID}.webp`));
});

test("parseProductListParams — valeurs invalides neutralisées", () => {
  const f = parseProductListParams({ status: "weird", page: "-3", category: "x", sort: "bad", stock: "low", promo: "1" });
  assert.equal(f.status, "");
  assert.equal(f.page, 1);
  assert.equal(f.category, "");
  assert.equal(f.sort, "order");
  assert.equal(f.stock, "low");
  assert.equal(f.onSale, true);
  assert.equal(parseProductListParams({ status: "all" }).status, "all");
  assert.equal(parseProductListParams({ category: "none" }).category, "none");
  assert.equal(parseProductListParams({ category: PRODUCT_ID }).category, PRODUCT_ID);
});

/* ── 2. Schémas ────────────────────────────────────────────────────── */

console.log(C.bold("\nValidation"));

test("produit valide → conversion centimes, SKU normalisé, défauts", () => {
  const r = createShopProductSchema.safeParse(baseProduct());
  assert.ok(r.success, JSON.stringify(!r.success && r.error.issues));
  const row = productInputToRow(r.data);
  assert.equal(row.price_cents, 44990);
  assert.equal(row.sale_price_cents, null);
  assert.equal(row.sku, "IP13-128-BLK");
  assert.equal(row.low_stock_threshold, 2);
  assert.equal(row.category_id, null);
  assert.equal(row.description, null);
  assert.equal(row.seo_noindex, false);
});

test("prix promo ≥ prix normal → refusé", () => {
  const r = createShopProductSchema.safeParse(baseProduct({ sale_price_chf: "449.90" }));
  assert.ok(!r.success);
  assert.ok(r.error.issues.some(i => i.path.join(".") === "sale_price_chf"));
});

test("prix promo valide accepté", () => {
  const r = createShopProductSchema.safeParse(baseProduct({ sale_price_chf: "399" }));
  assert.ok(r.success);
  assert.equal(r.data.sale_price_chf, 39900);
});

test("champs obligatoires, slug, statut, stock", () => {
  const r = createShopProductSchema.safeParse(
    baseProduct({ name: "  ", price_chf: "", slug: "Mon Slug", status: "published", stock_quantity: "-1" }),
  );
  assert.ok(!r.success);
  const fields = new Set(r.error.issues.map(i => i.path.join(".")));
  for (const f of ["name", "price_chf", "slug", "status", "stock_quantity"]) {
    assert.ok(fields.has(f), `erreur attendue sur ${f}`);
  }
});

test("SEO : limites 70 / 160 caractères", () => {
  const r = createShopProductSchema.safeParse(baseProduct({ seo_title: "x".repeat(71), seo_description: "y".repeat(161) }));
  assert.ok(!r.success);
  const fields = r.error.issues.map(i => i.path.join("."));
  assert.ok(fields.includes("seo_title") && fields.includes("seo_description"));
});

test("noindex coché → true", () => {
  const r = createShopProductSchema.safeParse(baseProduct({ seo_noindex: "on" }));
  assert.ok(r.success && r.data.seo_noindex === true);
});

test("modification : product_id et expected_updated_at obligatoires", () => {
  assert.ok(!updateShopProductSchema.safeParse(baseProduct()).success);
  const ok = updateShopProductSchema.safeParse({
    ...baseProduct(), product_id: PRODUCT_ID, expected_updated_at: "2026-09-14T10:00:00.123+00:00",
  });
  assert.ok(ok.success);
});

test("catégorie : slug et nom validés", () => {
  assert.ok(createShopCategorySchema.safeParse({ name: "Accessoires", slug: "accessoires", status: "active", sort_order: "" }).success);
  assert.ok(!createShopCategorySchema.safeParse({ name: "", slug: "--", status: "active" }).success);
});

test("stock rapide : entier ≥ 0", () => {
  assert.ok(shopProductStockSchema.safeParse({ product_id: PRODUCT_ID, stock_quantity: "12" }).success);
  assert.ok(!shopProductStockSchema.safeParse({ product_id: PRODUCT_ID, stock_quantity: "-2" }).success);
  assert.ok(!shopProductStockSchema.safeParse({ product_id: PRODUCT_ID, stock_quantity: "2.5" }).success);
});

test("image : chemin d'un autre produit refusé, taille max 5 Mo", () => {
  const base = { product_id: PRODUCT_ID, width: 1600, height: 1200, size_bytes: 180_000, mime_type: "image/webp", alt: "" };
  assert.ok(registerShopImageSchema.safeParse({ ...base, storage_path: `products/${PRODUCT_ID}/${IMAGE_UUID}.webp` }).success);
  assert.ok(!registerShopImageSchema.safeParse({ ...base, storage_path: `products/${OTHER_ID}/${IMAGE_UUID}.webp` }).success);
  assert.ok(!registerShopImageSchema.safeParse({ ...base, storage_path: `products/${PRODUCT_ID}/${IMAGE_UUID}.webp`, size_bytes: 6 * 1024 * 1024 }).success);
  assert.ok(!registerShopImageSchema.safeParse({ ...base, storage_path: `products/${PRODUCT_ID}/${IMAGE_UUID}.webp`, mime_type: "image/svg+xml" }).success);
});

/* ── 3. Erreurs DB ─────────────────────────────────────────────────── */

console.log(C.bold("\nErreurs base de données"));

test("unicité slug / SKU → erreur sur le champ", () => {
  const slug = mapShopDbError({ code: "23505", message: 'duplicate key value violates unique constraint "uq_shop_products_slug"' }, "t");
  assert.deepEqual(Object.keys(slug.fieldErrors ?? {}), ["slug"]);
  const sku = mapShopDbError({ code: "23505", message: 'duplicate key value violates unique constraint "uq_shop_products_sku"' }, "t");
  assert.deepEqual(Object.keys(sku.fieldErrors ?? {}), ["sku"]);
});

test("RLS → message non autorisé, erreur inconnue → message générique sans détail SQL", () => {
  assert.match(mapShopDbError({ code: "42501", message: "new row violates row-level security policy" }, "t").message, /non autorisée/);
  const original = console.error;
  console.error = () => {};
  try {
    const r = mapShopDbError({ code: "XX000", message: "internal: relation secret_table" }, "t");
    assert.ok(!r.message.includes("secret_table"));
  } finally {
    console.error = original;
  }
});

/* ── 4. Navigation par rôle ────────────────────────────────────────── */

console.log(C.bold("\nNavigation admin"));

test("admin / editor voient la section Boutique", () => {
  for (const role of ["admin", "editor"]) {
    const nav = getVisibleAdminNavHrefs(role);
    for (const href of ["/admin/boutique", "/admin/boutique/produits", "/admin/boutique/categories",
      "/admin/boutique/commandes", "/admin/boutique/stock", "/admin/boutique/promotions"]) {
      assert.ok(nav.includes(href), `${role} devrait voir ${href}`);
    }
    assert.ok(nav.includes("/admin/marques") && nav.includes("/admin/integrations/instagram"));
  }
});

test("instagram_reviewer ne voit pas la Boutique", () => {
  const nav = getVisibleAdminNavHrefs("instagram_reviewer");
  assert.deepEqual(nav, ["/admin/integrations/instagram"]);
});

/* ── 5. Contrôles statiques de sécurité ────────────────────────────── */

console.log(C.bold("\nSécurité (analyse statique)"));

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

const SHOP_DIRS = [
  join(ROOT, "app/(fr)/admin/(dashboard)/boutique"),
  join(ROOT, "components/admin/shop"),
  join(ROOT, "lib/shop/admin"),
];
const shopFiles = SHOP_DIRS.flatMap(walk);

test("aucune Secret key / client service_role dans le code Boutique", () => {
  assert.ok(shopFiles.length > 10, "fichiers Boutique introuvables");
  for (const file of shopFiles) {
    const src = readFileSync(file, "utf8");
    assert.ok(!/process\.env\.SUPABASE_SECRET_KEY/.test(src), `${file} lit SUPABASE_SECRET_KEY`);
    assert.ok(!/from\s+['"]@\/lib\/supabase\/admin['"]/.test(src), `${file} importe lib/supabase/admin`);
    assert.ok(!/createSupabaseAdminClient/.test(src), `${file} utilise le client admin`);
  }
});

test("chaque page Boutique appelle requireAdminProfile()", () => {
  const pages = shopFiles.filter(f => f.endsWith("page.tsx"));
  assert.ok(pages.length >= 8, `8 pages attendues, ${pages.length} trouvées`);
  for (const page of pages) {
    assert.ok(readFileSync(page, "utf8").includes("await requireAdminProfile()"), `${page} non protégée`);
  }
});

test("chaque Server Action Boutique exige le rôle admin", () => {
  const actionFiles = shopFiles.filter(f => f.endsWith("actions.ts"));
  assert.equal(actionFiles.length, 2);
  for (const file of actionFiles) {
    const src = readFileSync(file, "utf8");
    assert.ok(src.startsWith("'use server'"), `${file} sans 'use server'`);
    assert.ok(/profile\.role === 'admin'/.test(src), `${file} sans contrôle de rôle`);
    const chunks = src.split(/export async function /).slice(1);
    assert.ok(chunks.length > 0);
    for (const chunk of chunks) {
      const name = chunk.slice(0, chunk.indexOf("("));
      assert.ok(chunk.includes("await canWrite()"), `${name} ne vérifie pas le rôle`);
    }
  }
});

const sql016 = readFileSync(join(ROOT, "supabase/migrations/016_shop_catalog.sql"), "utf8");
const sql017 = readFileSync(join(ROOT, "supabase/migrations/017_shop_product_images_storage.sql"), "utf8");

test("migration 016 : RLS activé sur les 3 tables", () => {
  for (const t of ["shop_categories", "shop_products", "shop_product_images"]) {
    assert.ok(sql016.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`), `RLS manquant : ${t}`);
  }
});

test("migration 016 : lecture publique limitée aux lignes actives", () => {
  const policies = [...sql016.matchAll(/CREATE POLICY "([^"]+)"[\s\S]*?;/g)].map(m => ({ name: m[1], body: m[0] }));
  const publicPolicies = policies.filter(p => /TO anon/.test(p.body));
  assert.equal(publicPolicies.length, 3);
  for (const p of publicPolicies) {
    assert.match(p.body, /FOR SELECT/, `${p.name} : anon ne doit avoir que SELECT`);
  }
  // Produits et catégories : filtre direct sur le statut
  for (const name of ["public_read_active_shop_products", "public_read_active_shop_categories"]) {
    const p = publicPolicies.find(x => x.name === name);
    assert.ok(p, `${name} introuvable`);
    assert.match(p.body, /USING \(status = 'active'\)/, `${name} : filtre status actif manquant`);
  }
  // Images : visibles seulement via un produit visible (sous-requête soumise à la RLS produits)
  const images = publicPolicies.find(x => x.name === "public_read_active_shop_product_images");
  assert.ok(images, "policy images introuvable");
  assert.match(images.body, /EXISTS \(\s*SELECT 1 FROM public\.shop_products p\s+WHERE p\.id = shop_product_images\.product_id/);
});

test("migration 016 : écritures réservées aux admins", () => {
  const policies = [...sql016.matchAll(/CREATE POLICY "([^"]+)"[\s\S]*?;/g)].map(m => m[0]);
  const writes = policies.filter(p => /FOR (INSERT|UPDATE|DELETE|ALL)/.test(p));
  assert.ok(writes.length >= 7);
  for (const p of writes) {
    assert.match(p, /TO authenticated/);
    assert.match(p, /has_admin_role\('admin'\)/);
  }
  assert.ok(!/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*TO anon/.test(sql016), "anon ne doit recevoir aucun droit d'écriture");
});

function anonProductGrantColumns(): string[] {
  const grant = /GRANT SELECT \(([\s\S]*?)\) ON public\.shop_products TO anon/.exec(sql016);
  assert.ok(grant, "GRANT colonnes anon introuvable");
  return grant[1].split(",").map(c => c.trim()).filter(Boolean);
}

test("migration 016 : anon = exactement les colonnes publiques", () => {
  assert.deepEqual([...anonProductGrantColumns()].sort(), [...SHOP_PRODUCT_PUBLIC_COLUMNS].sort());
  assert.ok(!/GRANT SELECT ON public\.shop_products\s+TO anon/.test(sql016), "GRANT table entière à anon");
});

test("migration 016 : SKU, stock, statut, noindex et métadonnées refusés à anon", () => {
  const granted = new Set(anonProductGrantColumns());
  for (const col of [
    "sku", "stock_quantity", "low_stock_threshold", "stock_state", "status", "seo_noindex",
    "published_at", "archived_at", "created_at", "updated_at", "created_by", "updated_by",
  ]) {
    assert.ok(!granted.has(col), `${col} lisible par anon`);
    assert.ok((SHOP_PRODUCT_PRIVATE_COLUMNS as readonly string[]).includes(col), `${col} absent de la liste privée`);
  }
});

test("migration 016 : chaque colonne de shop_products est classée publique ou privée", () => {
  const block = /CREATE TABLE IF NOT EXISTS public\.shop_products \(([\s\S]*?)\n\);/.exec(sql016);
  assert.ok(block, "CREATE TABLE shop_products introuvable");
  const columns = [...block[1].matchAll(/^\s{2}([a-z_]+)\s+(uuid|text|integer|boolean|timestamptz)\b/gm)].map(m => m[1]);
  assert.ok(columns.length >= 20, `colonnes détectées : ${columns.length}`);
  const classified = new Set<string>([...SHOP_PRODUCT_PUBLIC_COLUMNS, ...SHOP_PRODUCT_PRIVATE_COLUMNS]);
  for (const col of columns) assert.ok(classified.has(col), `colonne non classée : ${col}`);
  for (const col of SHOP_PRODUCT_PUBLIC_COLUMNS) {
    assert.ok(!(SHOP_PRODUCT_PRIVATE_COLUMNS as readonly string[]).includes(col), `${col} à la fois publique et privée`);
  }
});

test("migration 016 : policy images publique sans colonne non accordée à anon", () => {
  const policy = /CREATE POLICY "public_read_active_shop_product_images"[\s\S]*?;/.exec(sql016);
  assert.ok(policy);
  const sub = /SELECT 1 FROM public\.shop_products p([\s\S]*?)\)\);/.exec(policy[0]);
  assert.ok(sub, "sous-requête introuvable");
  for (const ref of sub[1].matchAll(/\bp\.([a-z_]+)/g)) {
    assert.ok((SHOP_PRODUCT_PUBLIC_COLUMNS as readonly string[]).includes(ref[1]), `p.${ref[1]} non lisible par anon`);
  }
});

test("migration 016 : aucune modification des tables Réparations", () => {
  for (const t of ["brands", "device_models", "device_families", "repair_types", "repair_offers", "device_categories"]) {
    assert.ok(!new RegExp(`(ALTER|DROP|UPDATE|DELETE FROM|INSERT INTO)\\s+(TABLE\\s+)?public\\.${t}\\b`).test(sql016), `${t} modifiée`);
  }
});

test("migration 017 : écriture Storage réservée aux admins, pas de lecture anon", () => {
  assert.ok(!/TO anon/.test(sql017));
  for (const cmd of ["INSERT", "UPDATE", "DELETE"]) {
    assert.match(sql017, new RegExp(`FOR ${cmd} TO authenticated[\\s\\S]*?has_admin_role\\('admin'\\)`));
  }
  assert.match(sql017, /5242880/);
});

/* ── Résumé ─────────────────────────────────────────────────────────── */

console.log(`\n${passed} réussi(s), ${failed} échoué(s)\n`);
if (failed > 0) process.exit(1);
