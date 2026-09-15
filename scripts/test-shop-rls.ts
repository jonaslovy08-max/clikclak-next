#!/usr/bin/env tsx
/**
 * scripts/test-shop-rls.ts
 *
 * Vérifie en conditions réelles les politiques RLS et Storage de la Boutique
 * (migrations 016 et 017), du point de vue d'un visiteur anonyme.
 *
 * Usage :
 *   npm run test:shop-rls
 *     → contrôles en LECTURE SEULE avec la clé publishable (aucune écriture).
 *
 *   npm run test:shop-rls -- --with-fixtures
 *     → crée temporairement 2 produits de test (1 brouillon, 1 actif) avec la
 *       Secret key (script serveur local uniquement), vérifie ce que voit anon,
 *       puis les supprime. Laisse des lignes dans admin_activity_logs
 *       (journal append-only, admin_user_id NULL).
 *
 * Codes de sortie : 0 = OK, 1 = échec, 2 = migrations non appliquées.
 * N'affiche jamais les valeurs des clés.
 */

import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  SHOP_PRODUCT_PRIVATE_COLUMNS,
  SHOP_PRODUCT_PUBLIC_COLUMNS,
} from "../lib/shop/admin/shared";

const C = {
  green:  (s: string) => `\x1b[32m${s}\x1b[0m`,
  red:    (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  bold:   (s: string) => `\x1b[1m${s}\x1b[0m`,
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ${C.green("✓")} ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ${C.red("✗")} ${name}`);
    console.log(`    ${err instanceof Error ? err.message : String(err)}`);
  }
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

function isMissingTable(error: { code?: string; message: string } | null): boolean {
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|Could not find the table/i.test(error.message));
}

async function main(): Promise<void> {
  const url      = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const pubKey   = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const withFixtures = process.argv.includes("--with-fixtures");

  if (!url || !pubKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY manquantes (.env.local).");
    process.exit(1);
  }

  const anon: SupabaseClient = createClient(url, pubKey, NO_SESSION);

  /* ── Présence des migrations ─────────────────────────────── */
  const probe = await anon.from("shop_products").select("id").limit(1);
  if (isMissingTable(probe.error)) {
    console.log(C.yellow("\nTables Boutique absentes : appliquez supabase/migrations/016_shop_catalog.sql puis 017.\n"));
    process.exit(2);
  }

  console.log(C.bold("\nVisiteur anonyme — base de données"));

  await test("shop_products : colonnes publiques lisibles", async () => {
    const { error } = await anon.from("shop_products").select(SHOP_PRODUCT_PUBLIC_COLUMNS.join(", ")).limit(5);
    assert(!error, `lecture des colonnes publiques refusée : ${error?.message}`);
  });

  for (const col of SHOP_PRODUCT_PRIVATE_COLUMNS) {
    await test(`shop_products : colonne ${col} non lisible`, async () => {
      const { error } = await anon.from("shop_products").select(`id, ${col}`).limit(1);
      assert(error, `${col} lisible par anon`);
    });
  }

  await test("shop_products : select('*') refusé (colonnes privées incluses)", async () => {
    const { error } = await anon.from("shop_products").select("*").limit(1);
    assert(error, "select('*') accepté pour anon");
  });

  await test("shop_products : filtre sur status refusé (pas d'oracle sur les brouillons)", async () => {
    const { data, error } = await anon.from("shop_products").select("id").eq("status", "draft");
    assert(error || (data ?? []).length === 0, "filtre sur status accepté et brouillons visibles");
  });

  await test("shop_products : INSERT refusé", async () => {
    const { error } = await anon.from("shop_products").insert({ name: "rls", slug: `rls-${Date.now()}`, price_cents: 100 });
    assert(error, "insertion anonyme acceptée");
  });

  await test("shop_products : UPDATE refusé", async () => {
    const { data, error } = await anon.from("shop_products").update({ name: "piraté" }).neq("id", randomUUID()).select("id");
    assert(error || (data ?? []).length === 0, "mise à jour anonyme acceptée");
  });

  await test("shop_categories : uniquement des catégories actives, écriture refusée", async () => {
    const { data, error } = await anon.from("shop_categories").select("id, status");
    assert(!error, `erreur inattendue : ${error?.message}`);
    assert((data ?? []).every(c => c.status === "active"), "catégorie archivée visible");
    const ins = await anon.from("shop_categories").insert({ name: "rls", slug: `rls-${Date.now()}` });
    assert(ins.error, "insertion anonyme de catégorie acceptée");
  });

  await test("shop_product_images : seulement celles de produits actifs", async () => {
    const { data: images, error } = await anon.from("shop_product_images").select("product_id").limit(1000);
    assert(!error, `erreur inattendue : ${error?.message}`);
    const ids = [...new Set((images ?? []).map(i => i.product_id as string))];
    if (ids.length === 0) return;
    const { data: products } = await anon.from("shop_products").select("id").in("id", ids);
    assert((products ?? []).length === ids.length, "image d'un produit non public visible");
  });

  await test("admin_activity_logs : non lisible", async () => {
    const { data } = await anon.from("admin_activity_logs").select("id").limit(1);
    assert((data ?? []).length === 0, "journal admin lisible par anon");
  });

  console.log(C.bold("\nVisiteur anonyme — Storage (bucket shop-products)"));

  await test("upload anonyme refusé", async () => {
    const path = `products/${randomUUID()}/${randomUUID()}.webp`;
    const { error } = await anon.storage
      .from("shop-products")
      .upload(path, new Blob([new Uint8Array([82, 73, 70, 70])], { type: "image/webp" }), { contentType: "image/webp" });
    assert(error, "upload anonyme accepté");
    if (/bucket not found/i.test(error.message)) throw new Error("bucket absent : appliquez la migration 017");
  });

  await test("listing anonyme vide", async () => {
    const { data } = await anon.storage.from("shop-products").list("products", { limit: 10 });
    assert((data ?? []).length === 0, "le contenu du bucket est listable par anon");
  });

  /* ── Fixtures (optionnel) ────────────────────────────────── */
  if (withFixtures) {
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!secretKey) {
      console.log(C.yellow("\n--with-fixtures ignoré : SUPABASE_SECRET_KEY absente."));
    } else {
      console.log(C.bold("\nFixtures (brouillon vs actif)"));
      const service = createClient(url, secretKey, NO_SESSION);
      const stamp   = Date.now();
      const created: string[] = [];

      try {
        const { data, error } = await service.from("shop_products").insert([
          { name: "RLS test brouillon", slug: `rls-test-draft-${stamp}`,  price_cents: 1000, status: "draft" },
          { name: "RLS test actif",     slug: `rls-test-active-${stamp}`, price_cents: 1000, status: "active" },
        ]).select("id, status");
        if (error) throw new Error(`création des fixtures : ${error.message}`);
        for (const row of data ?? []) created.push(row.id as string);
        const draft  = data!.find(r => r.status === "draft")!.id as string;
        const active = data!.find(r => r.status === "active")!.id as string;

        const imgs = await service.from("shop_product_images").insert([
          { product_id: draft,  storage_path: `products/${draft}/${randomUUID()}.webp` },
          { product_id: active, storage_path: `products/${active}/${randomUUID()}.webp` },
        ]);
        if (imgs.error) throw new Error(`création des images : ${imgs.error.message}`);

        await test("anon ne voit pas le produit brouillon", async () => {
          const { data: rows } = await anon.from("shop_products").select("id").eq("id", draft);
          assert((rows ?? []).length === 0, "brouillon visible");
        });
        await test("anon voit le produit actif (colonnes publiques)", async () => {
          const { data: rows, error: readError } = await anon
            .from("shop_products")
            .select(SHOP_PRODUCT_PUBLIC_COLUMNS.join(", "))
            .eq("id", active);
          assert(!readError, `lecture refusée : ${readError?.message}`);
          assert((rows ?? []).length === 1, "produit actif invisible");
        });
        await test("anon ne lit pas le SKU / stock / statut du produit actif", async () => {
          for (const col of ["sku", "stock_quantity", "status"]) {
            const { error: colError } = await anon.from("shop_products").select(`id, ${col}`).eq("id", active);
            assert(colError, `${col} lisible par anon`);
          }
        });
        await test("anon ne voit pas les images du brouillon", async () => {
          const { data: rows } = await anon.from("shop_product_images").select("id").eq("product_id", draft);
          assert((rows ?? []).length === 0, "image de brouillon visible");
        });
        await test("anon voit les images du produit actif", async () => {
          const { data: rows } = await anon.from("shop_product_images").select("id").eq("product_id", active);
          assert((rows ?? []).length === 1, "image de produit actif invisible");
        });
        await test("trigger : stock_state et published_at calculés", async () => {
          const { data: row } = await service.from("shop_products").select("stock_state, published_at").eq("id", active).single();
          assert(row?.stock_state === "out", `stock_state = ${row?.stock_state}`);
          assert(row?.published_at, "published_at non renseigné");
        });
      } finally {
        if (created.length > 0) {
          const { error } = await service.from("shop_products").delete().in("id", created);
          console.log(error ? C.red(`  Nettoyage échoué : ${error.message}`) : "  Fixtures supprimées.");
        }
      }
    }
  }

  console.log(`\n${passed} réussi(s), ${failed} échoué(s)\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
