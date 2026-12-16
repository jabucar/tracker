import { createFileRoute } from "@tanstack/react-router";
import { isAuthorized, unauthorized, unlock, clientIp, passcodeLength } from "@/lib/auth.server";

const GIST_ID = "d44df50f96d68a91d797e79e2443cc91";
const GH_TOKEN = process.env["GH_SYNC_TOKEN"] ?? "";

async function gistHeaders() {
  return {
    Authorization: `Bearer ${GH_TOKEN}`,
    "User-Agent": "MacroTracker",
    "Content-Type": "application/json",
    Accept: "application/vnd.github+json",
  };
}

type GistFile = { content?: string; truncated?: boolean; raw_url?: string } | null;

/** Reads the gist once and returns its files. */
async function readGist(): Promise<Record<string, GistFile> | null> {
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    headers: await gistHeaders(),
  });
  if (!res.ok) return null;
  const gist = (await res.json()) as { files: Record<string, GistFile> };
  return gist.files || {};
}

/** Parses one gist file. GitHub cuts file content at 1 MB in this API, so a
 * truncated file is downloaded in full from its raw_url. */
async function fileJson(file: GistFile | undefined): Promise<unknown> {
  if (!file) return null;
  let text = file.content ?? "";
  if (file.truncated && file.raw_url) {
    const raw = await fetch(file.raw_url, { headers: await gistHeaders() });
    if (!raw.ok) throw new Error("raw read failed");
    text = await raw.text();
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Keys become gist file names, so only allow simple ones (e.g. meals, gym, m_2026-12).
const KEY_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** Turns a value from the iPhone Shortcut into a number. `isCalories` enables the
 * guard for wrongly formatted calorie values (e.g. 45000 meaning 450 kcal); step
 * counts above 15 000 are real and are kept as they are. */
function extractNumber(val: unknown, isCalories = true): number {
  if (typeof val === "number") {
    if (isCalories && val > 15000) return Math.round(val / 100);
    return Math.round(val);
  }
  if (typeof val === "string") {
    let clean = val.trim();
    if (clean.includes(",") && !clean.includes(".")) {
      clean = clean.replace(",", ".");
    } else {
      clean = clean.replace(/,/g, "");
    }
    clean = clean.replace(/[^0-9.-]/g, "");
    const parsed = parseFloat(clean);
    if (isNaN(parsed)) return 0;
    if (isCalories && parsed > 15000) return Math.round(parsed / 100);
    return Math.round(parsed);
  }
  if (Array.isArray(val)) {
    return val.reduce((acc: number, item: unknown) => acc + extractNumber(item, isCalories), 0);
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("value" in obj) return extractNumber(obj["value"], isCalories);
    if ("qty" in obj) return extractNumber(obj["qty"], isCalories);
    if ("calories" in obj) return extractNumber(obj["calories"], isCalories);
    if ("cal" in obj) return extractNumber(obj["cal"], isCalories);
  }
  return 0;
}

function networkId(ip: string): string {
  if (!ip.includes(":") || /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip))
    return ip.replace(/^::ffff:/i, "");
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const tl = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(8 - h.length - tl.length).fill("0"), ...tl] : h;
  return (
    full
      .slice(0, 4)
      .map((x) => parseInt(x || "0", 16).toString(16))
      .join(":") + "::/64"
  );
}

export const Route = createFileRoute("/api/sync")({
  server: {
    handlers: {
      // GET /api/sync?key=meals  → returns the stored JSON for that key
      GET: async ({ request }) => {
        // GET /api/sync?key=whoami → { net } network id used by the app's passcode gate
        // (IPv4: full address, IPv6: first 4 groups = /64, because devices rotate IPv6 suffixes)
        if (new URL(request.url).searchParams.get("key") === "whoami") {
          const ip = clientIp(request);
          return Response.json(
            { net: ip ? networkId(ip) : null, len: passcodeLength() },
            { headers: { "Cache-Control": "no-store" } },
          );
        }
        if (!GH_TOKEN) return Response.json({ error: "Not configured" }, { status: 500 });
        if (!(await isAuthorized(request))) return unauthorized();
        const url = new URL(request.url);
        const noStore = { headers: { "Cache-Control": "no-store" } };

        // GET /api/sync?keys=meals,gym,m_2026-12 → { meals: …, gym: …, "m_2026-12": … }
        // One gist read for everything the app needs on start (was one request per key).
        const many = url.searchParams.get("keys");
        if (many !== null) {
          const keys = [...new Set(many.split(",").filter(Boolean))];
          if (!keys.length || keys.length > 20 || !keys.every((k) => KEY_RE.test(k)))
            return Response.json({ error: "Bad keys" }, { status: 400 });
          try {
            const files = await readGist();
            if (!files) return Response.json({ error: "Gist read failed" }, { status: 502 });
            const values = await Promise.all(keys.map((k) => fileJson(files[`${k}.json`])));
            return Response.json(Object.fromEntries(keys.map((k, i) => [k, values[i]])), noStore);
          } catch {
            return Response.json({ error: "Gist read failed" }, { status: 502 });
          }
        }

        const key = url.searchParams.get("key");
        if (!key || !KEY_RE.test(key))
          return Response.json({ error: "Missing key" }, { status: 400 });
        try {
          const files = await readGist();
          if (!files) return Response.json({ error: "Gist read failed" }, { status: 502 });
          return Response.json(await fileJson(files[`${key}.json`]), noStore);
        } catch {
          return Response.json({ error: "Gist read failed" }, { status: 502 });
        }
      },

      // POST /api/sync?key=steps  body: the data object to store
      POST: async ({ request }) => {
        if (!GH_TOKEN) return Response.json({ error: "Not configured" }, { status: 500 });
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        if (!key || !KEY_RE.test(key))
          return Response.json({ error: "Missing key" }, { status: 400 });

        const body = (await request.json().catch(() => null)) as any;
        if (body === null) return Response.json({ error: "Invalid body" }, { status: 400 });

        // POST /api/sync?key=unlock  body: { passcode } → { token } (see src/lib/auth.server.ts)
        if (key === "unlock") {
          const r = await unlock(request, body?.passcode);
          return r.ok
            ? Response.json({ token: r.token }, { headers: { "Cache-Control": "no-store" } })
            : Response.json({ error: r.error }, { status: r.status });
        }

        // iPhone Shortcuts post steps/calories here without a token, so these three keys
        // stay writable (write-only, merged into per-day numbers). Everything else needs one.
        const shortcutKey = key === "steps" || key === "calories" || key === "activity";
        if (!shortcutKey && !(await isAuthorized(request))) return unauthorized();

        const filename = `${key}.json`;
        let payloadToSave: any = body;

        // Activity sync (Shortcuts calories / steps)
        const isActivitySync =
          shortcutKey ||
          (body &&
            (body.cal !== undefined ||
              body.active_calories !== undefined ||
              body.steps !== undefined));

        if (isActivitySync && body && typeof body === "object" && !Array.isArray(body)) {
          let existingData: {
            days?: Record<string, { cal?: number; steps?: number; updatedAt?: string }>;
            latest?: number;
            latestDate?: string;
          } = { days: {} };

          // If the current history can't be read, stop instead of overwriting it with one day.
          try {
            const files = await readGist();
            if (!files) throw new Error("gist read failed");
            const parsed = (await fileJson(files[filename])) as any;
            if (parsed && typeof parsed === "object") {
              existingData = parsed.days ? parsed : { days: parsed };
            }
          } catch (e) {
            console.error("Gist read error during activity merge:", e);
            return Response.json({ error: "Gist read failed" }, { status: 502 });
          }

          if (!existingData.days) existingData.days = {};

          // Auto-detect date if not provided (default to current date in Zagreb/Central Europe)
          let dateStr = body.date;
          if (!dateStr || typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            dateStr = new Intl.DateTimeFormat("en-CA", {
              timeZone: "Europe/Zagreb",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(new Date());
          }

          const rawVal = body.cal ?? body.active_calories ?? body.calories ?? body.steps;
          const isSteps =
            body.steps !== undefined &&
            body.cal === undefined &&
            body.active_calories === undefined &&
            body.calories === undefined;
          const parsedVal = extractNumber(rawVal, !isSteps);

          const dayRecord = existingData.days[dateStr] || {};
          if (isSteps) {
            dayRecord.steps = parsedVal;
          } else {
            dayRecord.cal = parsedVal;
          }
          dayRecord.updatedAt = new Date().toISOString();

          existingData.days[dateStr] = dayRecord;
          existingData.latest = parsedVal;
          existingData.latestDate = dateStr;

          payloadToSave = existingData;
        }

        const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
          method: "PATCH",
          headers: await gistHeaders(),
          body: JSON.stringify({
            files: { [filename]: { content: JSON.stringify(payloadToSave) } },
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          console.error("gist patch failed", res.status, t.slice(0, 300));
          return Response.json({ error: "Gist write failed" }, { status: 502 });
        }
        // Shortcuts like to see what was stored; the app only needs { ok }.
        return Response.json(isActivitySync ? { ok: true, saved: payloadToSave } : { ok: true });
      },
    },
  },
});
