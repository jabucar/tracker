import { createFileRoute } from "@tanstack/react-router";
import { isAuthorized, unauthorized } from "@/lib/auth.server";
import { FOOD_LIST_FOR_PROMPT, foodById, foodByName, type Per100 } from "@/lib/foods.server";

// AI meal scan.
//
// POST /api/scan { mode: "meal", text?, images?: string[], image? }  (what the app uses)
//   images are data URLs, numbered "Photo 1", "Photo 2", ... in order so the user's text
//   can refer to them ("photo 2 is the sauce").
//   The model only lists the foods it sees and how many grams of each, picking an id
//   from our own nutrition table (src/lib/foods.server.ts). Calories and macros are then
//   computed here from that table (or from a nutrition label in the photo, or USDA
//   FoodData Central when FDC_API_KEY is set). The model's own per-100 g guess is only
//   used for foods nobody has data for.
//   Answer: { name, note, items: [{ name, grams, conf, src, match, per: {k,p,c,f} }] }
//
// POST /api/scan { prompt, image? }  (old free-form mode, kept for older app versions)
//
// Everything here works on free tiers: GEMINI_API_KEY from Google AI Studio (free),
// optional FDC_API_KEY from api.data.gov (free). Free Gemini quotas are counted per
// model, so when one model is rate-limited (429) or overloaded the next one is tried.
// GEMINI_MODELS (comma separated) overrides the model list without a code change.

const DEFAULT_MODELS = [
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
];

function models(): string[] {
  const env = (process.env["GEMINI_MODELS"] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return env.length ? env : DEFAULT_MODELS;
}

type Ask = { prompt: string; images: string[]; system?: string; schema?: unknown };
class AiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseJson(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new AiError("The AI did not answer in JSON", 502);
  }
}

async function askGemini(key: string, a: Ask): Promise<any> {
  const parts: Array<Record<string, unknown>> = [];
  a.images.forEach((img, i) => {
    const m = img.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return;
    if (a.images.length > 1) parts.push({ text: `Photo ${i + 1}:` });
    parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
  });
  parts.push({ text: a.prompt });

  let lastErr = "";
  let lastStatus = 502;
  let rateLimited = false;
  for (const model of models()) {
    let useSchema = !!a.schema;
    for (let attempt = 0; attempt < 3; attempt++) {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.2,
        responseMimeType: "application/json",
      };
      if (useSchema) generationConfig["responseJsonSchema"] = a.schema;
      let res: Response;
      try {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              ...(a.system ? { systemInstruction: { parts: [{ text: a.system }] } } : {}),
              contents: [{ role: "user", parts }],
              generationConfig,
            }),
            signal: AbortSignal.timeout(45_000),
          },
        );
      } catch (e: any) {
        lastErr = `${model}: ${e?.name === "TimeoutError" ? "timed out" : e?.message || "network error"}`;
        lastStatus = 504;
        break; // try the next model
      }

      if (res.ok) {
        const data = (await res.json()) as any;
        const cand = data?.candidates?.[0];
        const text = (cand?.content?.parts || [])
          .map((p: any) => (p?.thought ? "" : p?.text || ""))
          .join("");
        if (!text) {
          lastErr = `${model}: empty answer (${cand?.finishReason || data?.promptFeedback?.blockReason || "unknown"})`;
          lastStatus = 502;
          break;
        }
        return parseJson(text);
      }

      lastStatus = res.status;
      const errTxt = await res.text().catch(() => "");
      lastErr = `${model} (${res.status}): ${errTxt.slice(0, 200)}`;
      // Older models may not support a response schema: ask again without it.
      if (res.status === 400 && useSchema && /schema|response_?json/i.test(errTxt)) {
        useSchema = false;
        continue;
      }
      // Brief overload: wait a moment and try the same model once more.
      if ((res.status === 500 || res.status === 503 || res.status === 504) && attempt === 0) {
        await sleep(800);
        continue;
      }
      break;
    }
    if (lastStatus === 429) rateLimited = true;
    // 404 = model gone, 429 = this model's free quota is used up, 5xx = overloaded:
    // all of these are worth trying the next model. 400/401/403 are not.
    if (![404, 429, 500, 502, 503, 504].includes(lastStatus)) break;
  }
  if (rateLimited && [404, 429, 500, 502, 503, 504].includes(lastStatus)) {
    throw new AiError("Free Gemini limit reached for now. Wait a minute and try again.", 429);
  }
  throw new AiError("Gemini error: " + lastErr, lastStatus);
}

async function askOpenAiStyle(
  url: string,
  key: string,
  model: string,
  a: Ask,
  jsonMode: boolean,
): Promise<any> {
  const content: any[] = [];
  a.images.forEach((img, i) => {
    if (a.images.length > 1) content.push({ type: "text", text: `Photo ${i + 1}:` });
    content.push({ type: "image_url", image_url: { url: img } });
  });
  content.push({ type: "text", text: a.prompt });
  const messages: any[] = [];
  if (a.system) messages.push({ role: "system", content: a.system });
  messages.push({ role: "user", content });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (res.status === 429) throw new AiError("Too many AI requests. Wait a moment.", 429);
  if (!res.ok) throw new AiError(`AI provider error (${res.status})`, 502);
  const data = (await res.json()) as any;
  return parseJson(data?.choices?.[0]?.message?.content || "");
}

/** Sends one request to the first configured provider (Gemini first). */
async function askAi(a: Ask): Promise<any> {
  const geminiKey = process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"];
  const openRouterKey = process.env["OPENROUTER_API_KEY"];
  const openAiKey = process.env["OPENAI_API_KEY"];
  if (geminiKey) return askGemini(geminiKey, a);
  if (openRouterKey) {
    const model = process.env["OPENROUTER_MODEL"] || "google/gemini-2.5-flash:free";
    return askOpenAiStyle(
      "https://openrouter.ai/api/v1/chat/completions",
      openRouterKey,
      model,
      a,
      false,
    );
  }
  if (openAiKey)
    return askOpenAiStyle(
      "https://api.openai.com/v1/chat/completions",
      openAiKey,
      "gpt-4o-mini",
      a,
      true,
    );
  throw new AiError(
    "Nije postavljen API ključ. Dodaj GEMINI_API_KEY u Vercel Environment Variables.",
    500,
  );
}

// ---------------------------------------------------------------------------
// Meal mode

const MEAL_SYSTEM = `You are a careful dietitian who logs meals from photos and descriptions.
Your job is only to say WHAT food is there and HOW MANY GRAMS of each. You do not compute totals.

Rules:
- List each distinct food separately (e.g. "rice", "chicken breast", "salad"), not one combined dish, unless it is a single mixed dish (stew, burek, lasagne) that is in the food list.
- grams = edible weight as eaten (cooked weight for cooked food, without bones, peels or packaging).
- Estimate portion size from visual cues: a dinner plate is about 26 cm, a fork about 19 cm, a slice of bread about 30-40 g, an egg about 50 g, a tablespoon of oil about 10 g.
- Add likely hidden calories as their own items when there are signs of them: oil used for frying or roasting, butter, dressing, sauces, sugar in drinks.
- If the user's text gives amounts or ingredients, trust it over what you see.
- If a packaged product's nutrition label is visible, return the product as one item with source "label", copy its per-100 g values exactly, and use the amount the user ate (or the whole package if unclear).
- food_id: pick the closest id from the FOOD LIST. Use "" only when nothing in the list is a reasonable match.
- kcal_100g / protein_100g / carbs_100g / fat_100g: per-100 g values. Copy them from the label if there is one, otherwise give your best estimate (only used when food_id is "").
- confidence: how sure you are about the food AND the amount.
- name: short English name (max 4 words). meal_name: short name for the whole meal.
- note: one short sentence with the main assumption (e.g. "assumed 1 tbsp oil for frying"). Empty if none.
- If there is no food at all, return an empty items list and say so in note.

FOOD LIST (id: names):
${FOOD_LIST_FOR_PROMPT}`;

const MEAL_SCHEMA = {
  type: "object",
  properties: {
    meal_name: { type: "string" },
    items: {
      type: "array",
      maxItems: 15,
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          food_id: { type: "string" },
          grams: { type: "number", minimum: 0 },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          source: { type: "string", enum: ["photo", "label", "text"] },
          kcal_100g: { type: "number", minimum: 0 },
          protein_100g: { type: "number", minimum: 0 },
          carbs_100g: { type: "number", minimum: 0 },
          fat_100g: { type: "number", minimum: 0 },
        },
        required: [
          "name",
          "food_id",
          "grams",
          "confidence",
          "source",
          "kcal_100g",
          "protein_100g",
          "carbs_100g",
          "fat_100g",
        ],
        propertyOrdering: [
          "name",
          "food_id",
          "grams",
          "confidence",
          "source",
          "kcal_100g",
          "protein_100g",
          "carbs_100g",
          "fat_100g",
        ],
      },
    },
    note: { type: "string" },
  },
  required: ["meal_name", "items", "note"],
  propertyOrdering: ["meal_name", "items", "note"],
};

function num(v: unknown, max = 100000): number {
  const x = typeof v === "string" ? parseFloat(v.replace(",", ".")) : Number(v);
  return isFinite(x) && x > 0 ? Math.min(max, Math.round(x * 10) / 10) : 0;
}

const fdcCache = new Map<string, Per100 | null>();

/** Optional: per-100 g values from USDA FoodData Central (free key, FDC_API_KEY). */
async function usda(query: string): Promise<Per100 | null> {
  const key = process.env["FDC_API_KEY"];
  const q = query.trim().toLowerCase().slice(0, 60);
  if (!key || !q) return null;
  if (fdcCache.has(q)) return fdcCache.get(q)!;
  try {
    const url =
      "https://api.nal.usda.gov/fdc/v1/foods/search?pageSize=3&dataType=Foundation,SR%20Legacy&query=" +
      encodeURIComponent(q);
    const res = await fetch(url, {
      headers: { "X-Api-Key": key },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    for (const food of data?.foods || []) {
      const get = (nums: string[], names: RegExp) => {
        const hit = (food.foodNutrients || []).find(
          (x: any) =>
            nums.includes(String(x.nutrientNumber)) || names.test(String(x.nutrientName || "")),
        );
        return hit ? num(hit.value) : 0;
      };
      // 208 = Energy (kcal); Foundation foods often only have 957/958 (Atwater energy).
      let k = 0;
      for (const x of food.foodNutrients || []) {
        const unit = String(x.unitName || "").toUpperCase();
        if (unit === "KCAL" && ["208", "957", "958"].includes(String(x.nutrientNumber))) {
          k = num(x.value);
          if (k) break;
        }
      }
      const per = {
        k,
        p: get(["203"], /^Protein$/i),
        c: get(["205"], /^Carbohydrate, by difference$/i),
        f: get(["204"], /^Total lipid \(fat\)$/i),
      };
      if (per.k) {
        fdcCache.set(q, per);
        return per;
      }
    }
    fdcCache.set(q, null);
    return null;
  } catch {
    return null;
  }
}

async function mealScan(text: string, images: string[]) {
  const n = images.length;
  const prompt =
    (n === 1
      ? "The photo shows the meal (or a food package / nutrition label). "
      : n > 1
        ? `There are ${n} photos, labelled Photo 1 to Photo ${n} in order. Together they show ONE meal (different angles, parts of the meal, or a package / nutrition label). When the user mentions a photo by number (e.g. "photo 2", "slika 2", "#2", "2nd picture"), use that photo for it. Do not count the same food twice when it appears in several photos. `
        : "There is no photo. ") +
    (text ? `What the user says about it: ${text}` : "The user gave no extra text.") +
    "\nList the foods and grams as JSON.";
  const d = await askAi({ prompt, images, system: MEAL_SYSTEM, schema: MEAL_SCHEMA });

  const raw: any[] = Array.isArray(d?.items) ? d.items.slice(0, 15) : [];
  const items = await Promise.all(
    raw.map(async (it) => {
      const name = String(it?.name || "Food").slice(0, 50);
      const grams = num(it?.grams, 5000);
      const conf = ["high", "medium", "low"].includes(it?.confidence) ? it.confidence : "medium";
      const ai: Per100 = {
        k: num(it?.kcal_100g, 950),
        p: num(it?.protein_100g, 100),
        c: num(it?.carbs_100g, 100),
        f: num(it?.fat_100g, 100),
      };
      // A nutrition label beats every table.
      if (it?.source === "label" && ai.k)
        return { name, grams, conf, src: "label", match: "", per: ai };
      const food = foodById(it?.food_id) || foodByName(name);
      if (food) return { name, grams, conf, src: "db", match: food.name, per: food.per };
      const fdc = await usda(name);
      if (fdc) return { name, grams, conf, src: "usda", match: "", per: fdc };
      return { name, grams, conf, src: "ai", match: "", per: ai };
    }),
  );
  return {
    name: String(d?.meal_name || "Scanned meal").slice(0, 60),
    note: String(d?.note || "").slice(0, 200),
    items: items.filter((x) => x.grams > 0),
  };
}

// ---------------------------------------------------------------------------

export const Route = createFileRoute("/api/scan")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await isAuthorized(request))) return unauthorized();
        const geminiKey = process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"];
        if (!geminiKey)
          return Response.json(
            { error: "GEMINI_API_KEY is not set in environment" },
            { status: 500 },
          );
        try {
          const res = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
            {
              headers: { "x-goog-api-key": geminiKey },
            },
          );
          const data = (await res.json().catch(() => ({}))) as any;
          const available = (data.models || []).map((m: any) =>
            String(m.name).replace(/^models\//, ""),
          );
          return Response.json({
            using: models().map((m) => ({ model: m, available: available.includes(m) })),
            fdc: !!process.env["FDC_API_KEY"],
            count: available.length,
            models: available.filter((m: string) => m.includes("gemini")).slice(0, 40),
          });
        } catch (e: any) {
          return Response.json({ error: e?.message }, { status: 500 });
        }
      },
      POST: async ({ request }) => {
        if (!(await isAuthorized(request))) return unauthorized();
        const body = (await request.json().catch(() => ({}))) as {
          mode?: unknown;
          text?: unknown;
          prompt?: unknown;
          image?: unknown;
          images?: unknown;
        };
        const isImg = (v: unknown): v is string =>
          typeof v === "string" && v.startsWith("data:image/") && v.length < 8_000_000;
        const list: unknown[] = Array.isArray(body.images) ? body.images : [body.image];
        const images = list.filter(isImg).slice(0, 5);
        try {
          if (body.mode === "meal") {
            const text = typeof body.text === "string" ? body.text.slice(0, 1000).trim() : "";
            if (!text && !images.length)
              return Response.json({ error: "Add a photo or some text" }, { status: 400 });
            return Response.json(await mealScan(text, images));
          }
          const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 4000) : "";
          if (!prompt) return Response.json({ error: "Missing prompt" }, { status: 400 });
          return Response.json(await askAi({ prompt, images: images.slice(0, 1) }));
        } catch (e: any) {
          const status = e instanceof AiError ? e.status : 500;
          console.error("scan error:", e?.message);
          return Response.json({ error: e?.message || "AI error" }, { status });
        }
      },
    },
  },
});
