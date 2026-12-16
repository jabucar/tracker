// Server-side passcode check for the tracker API.
//
// The passcode lives only on the server (env APP_PASSCODE). When the app sends the
// right passcode to POST /api/sync?key=unlock it gets back a token, which it stores
// and sends on every later request in the `x-tracker-token` header. The token is an
// HMAC of the passcode, so changing APP_PASSCODE signs every device out.
//
// Env vars:
//   APP_PASSCODE  the passcode, 4–8 digits (falls back to the old one so nothing breaks
//                 before it is set, but the old one is public in git history)
//   AUTH_SECRET   optional signing key; falls back to GH_SYNC_TOKEN

const FALLBACK_PASSCODE = "1875";

function passcode(): string {
  return (process.env["APP_PASSCODE"] || FALLBACK_PASSCODE).trim();
}

/** Number of digits, so the app knows when the code is complete (4–8 digits are supported). */
export function passcodeLength(): number {
  return passcode().length;
}

function secret(): string {
  return process.env["AUTH_SECRET"] || process.env["GH_SYNC_TOKEN"] || "";
}

function b64url(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function expectedToken(): Promise<string> {
  return sign("tracker-v1:" + passcode());
}

/** True when auth can work at all (a signing secret is configured). */
export function authConfigured(): boolean {
  return secret().length > 0;
}

// Best-effort brute-force brake: per-IP failure counter, kept in memory of the
// running server instance. Serverless instances don't share it, so a slow
// response on every wrong guess is the main protection.
const failures = new Map<string, { n: number; until: number }>();

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") || "";
  return (fwd.split(",")[0] || request.headers.get("x-real-ip") || "").trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Checks a passcode attempt. Returns a token on success, or null. */
export async function unlock(
  request: Request,
  attempt: unknown,
): Promise<{ ok: true; token: string } | { ok: false; status: number; error: string }> {
  if (!authConfigured()) return { ok: false, status: 500, error: "Not configured" };
  const ip = clientIp(request);
  const now = Date.now();
  const f = failures.get(ip);
  if (f && f.until > now) return { ok: false, status: 429, error: "Too many attempts" };

  const given = typeof attempt === "string" ? attempt.trim() : "";
  if (given && safeEqual(await sign("tracker-v1:" + given), await expectedToken())) {
    failures.delete(ip);
    return { ok: true, token: await expectedToken() };
  }

  const n = (f?.n || 0) + 1;
  // After 5 wrong tries, lock this IP out for 1 min, doubling up to 1 hour.
  const until = n >= 5 ? now + Math.min(3_600_000, 60_000 * 2 ** (n - 5)) : 0;
  failures.set(ip, { n, until });
  if (failures.size > 5000) failures.clear();
  await sleep(1000);
  return { ok: false, status: 401, error: "Wrong passcode" };
}

/** Reads the token from the `x-tracker-token` header or the `token` query param. */
export async function isAuthorized(request: Request): Promise<boolean> {
  if (!authConfigured()) return false;
  const url = new URL(request.url);
  const token = request.headers.get("x-tracker-token") || url.searchParams.get("token") || "";
  return token.length > 0 && safeEqual(token, await expectedToken());
}

export function unauthorized(): Response {
  return Response.json(
    { error: "Unauthorized" },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}
