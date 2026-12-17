import { createFileRoute } from "@tanstack/react-router";
import { isAuthorized, unauthorized } from "@/lib/auth.server";

// Barcode lookup: GET /api/food?barcode=3017620422003
//
// Looks the product up in Open Food Facts (free, no key, best coverage for EU and
// Croatian shop products). Open Food Facts asks apps to send their own User-Agent and
// allows about 15 product reads per minute per IP, so results are cached here (in
// memory, per server instance) and on the phone (localStorage, see js/barcode.js).
//
// Answer: { found: true, product: { code, name, brand, qty, serving, per: {k,p,c,f} } }
//      or { found: false } (unknown product or no nutrition data).

const UA = "MacroTracker/1.31 (personal calorie tracker; https://github.com/jabucar/tracker)";
const FIELDS = [
  "code",
  "product_name",
  "product_name_hr",
  "product_name_en",
  "generic_name",
  "brands",
  "quantity",
  "serving_quantity",
  "serving_size",
  "nutriments",
].join(",");

type Product = {
  code: string;
  name: string;
  brand: string;
  qty: string;
  serving: number;
  per: { k: number; p: number; c: number; f: number; fi: number };
  missing: boolean;
};
type Hit = { at: number; found: boolean; product?: Product | undefined };

const cache = new Map<string, Hit>();
const DAY = 24 * 3600 * 1000;

function n(v: unknown): number {
  const x = typeof v === "string" ? parseFloat(v.replace(",", ".")) : Number(v);
  return isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : 0;
}

function toProduct(code: string, p: any): Product | null {
  const m = p?.nutriments || {};
  let k = n(m["energy-kcal_100g"]);
  // Some products only give kJ.
  if (!k && n(m["energy_100g"])) k = Math.round(n(m["energy_100g"]) / 4.184);
  const per = { k, p: n(m["proteins_100g"]), c: n(m["carbohydrates_100g"]), f: n(m["fat_100g"]), fi: n(m["fiber_100g"]) };
  const name = String(
    p?.product_name_hr || p?.product_name || p?.product_name_en || p?.generic_name || "",
  ).trim();
  if (!name && !per.k) return null;
  return {
    code,
    name: (name || "Product " + code).slice(0, 80),
    brand: (String(p?.brands || "").split(",")[0] ?? "").trim().slice(0, 40),
    qty: String(p?.quantity || "").slice(0, 30),
    serving: n(p?.serving_quantity),
    per,
    missing: !per.k && !per.p && !per.c && !per.f,
  };
}

export const Route = createFileRoute("/api/food")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await isAuthorized(request))) return unauthorized();
        const code = (new URL(request.url).searchParams.get("barcode") || "").replace(/\D/g, "");
        if (code.length < 6 || code.length > 14)
          return Response.json({ error: "Invalid barcode" }, { status: 400 });

        const hit = cache.get(code);
        // Found products are kept a week, misses an hour (someone may add the product).
        if (hit && Date.now() - hit.at < (hit.found ? 7 * DAY : 3600 * 1000)) {
          return Response.json({ found: hit.found, product: hit.product });
        }

        try {
          const res = await fetch(
            `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`,
            {
              headers: { "User-Agent": UA, Accept: "application/json" },
              signal: AbortSignal.timeout(8000),
            },
          );
          if (res.status === 404) {
            cache.set(code, { at: Date.now(), found: false });
            return Response.json({ found: false });
          }
          if (res.status === 429) {
            return Response.json(
              { error: "Open Food Facts is busy. Try again in a minute." },
              { status: 429 },
            );
          }
          if (!res.ok)
            return Response.json({ error: "Open Food Facts error " + res.status }, { status: 502 });
          const data = (await res.json()) as any;
          const product =
            data?.status === 1 || data?.product ? toProduct(code, data.product) : null;
          if (cache.size > 2000) cache.clear();
          cache.set(code, { at: Date.now(), found: !!product, product: product ?? undefined });
          return Response.json({ found: !!product, product });
        } catch (e: any) {
          return Response.json(
            { error: e?.name === "TimeoutError" ? "Open Food Facts timed out" : "Lookup failed" },
            { status: 502 },
          );
        }
      },
    },
  },
});
