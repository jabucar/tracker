import { createFileRoute } from "@tanstack/react-router";

const GIST_ID = "d44df50f96d68a91d797e79e2443cc91";
const GH_TOKEN = process.env["GH_SYNC_TOKEN"] ?? "";
const SESSION_SECRET = process.env["SESSION_SECRET"] ?? "dev-secret-change-me";

async function gistHeaders() {
  return {
    Authorization: `Bearer ${GH_TOKEN}`,
    "User-Agent": "MacroTracker",
    "Content-Type": "application/json",
    Accept: "application/vnd.github+json",
  };
}

// Simple password hashing using Web Crypto API (SHA-256 + salt)
async function hashPassword(password: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const encoder = new TextEncoder();
  const saltBytes = salt ? new Uint8Array(Buffer.from(salt, "hex")) : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Buffer.from(saltBytes).toString("hex");

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password + saltHex),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const hashBuffer = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    256
  );

  return { hash: Buffer.from(hashBuffer).toString("hex"), salt: saltHex };
}

async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const { hash: newHash } = await hashPassword(password, salt);
  return newHash === hash;
}

// Simple session token generation
function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Buffer.from(bytes).toString("hex");
}

// Session storage in Gist (key: sessions.json)
async function readSessions(): Promise<Record<string, { userId: string; expires: number }>> {
  if (!GH_TOKEN) return {};
  try {
    const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, { headers: await gistHeaders() });
    if (!res.ok) return {};
    const gist = await res.json() as { files: Record<string, { content: string } | null> };
    const file = gist.files["sessions.json"];
    if (!file?.content) return {};
    return JSON.parse(file.content);
  } catch {
    return {};
  }
}

async function writeSessions(sessions: Record<string, { userId: string; expires: number }>): Promise<void> {
  if (!GH_TOKEN) return;
  await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: await gistHeaders(),
    body: JSON.stringify({ files: { "sessions.json": { content: JSON.stringify(sessions) } } }),
  });
}

async function readUsers(): Promise<Record<string, { username: string; passwordHash: string; salt: string; createdAt: string; profile: any }>> {
  if (!GH_TOKEN) return {};
  try {
    const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, { headers: await gistHeaders() });
    if (!res.ok) return {};
    const gist = await res.json() as { files: Record<string, { content: string } | null> };
    const file = gist.files["users.json"];
    if (!file?.content) return {};
    return JSON.parse(file.content);
  } catch {
    return {};
  }
}

async function writeUsers(users: Record<string, { username: string; passwordHash: string; salt: string; createdAt: string; profile: any }>): Promise<void> {
  if (!GH_TOKEN) return;
  await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: await gistHeaders(),
    body: JSON.stringify({ files: { "users.json": { content: JSON.stringify(users) } } }),
  });
}

async function getUserFromSession(request: Request): Promise<{ userId: string; user: any } | null> {
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(/session=([^;]+)/);
  if (!match) return null;

  const sessions = await readSessions();
  const session = sessions[match[1]];
  if (!session || session.expires < Date.now()) return null;

  const users = await readUsers();
  const user = users[session.userId];
  if (!user) return null;

  return { userId: session.userId, user };
}

export const Route = createFileRoute("/api/auth")({
  server: {
    handlers: {
      // POST /api/auth/register - Register new user
      POST: async ({ request }) => {
        if (!GH_TOKEN) return Response.json({ error: "Not configured" }, { status: 500 });

        const url = new URL(request.url);
        const action = url.searchParams.get("action") || "register";

        if (action === "register") {
          const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
          if (!body?.username || !body?.password) {
            return Response.json({ error: "Username and password required" }, { status: 400 });
          }

          const users = await readUsers();
          if (users[body.username.toLowerCase()]) {
            return Response.json({ error: "Username already exists" }, { status: 409 });
          }

          const { hash, salt } = await hashPassword(body.password);
          const userId = body.username.toLowerCase();
          const now = new Date().toISOString();

          users[userId] = {
            username: body.username,
            passwordHash: hash,
            salt,
            createdAt: now,
            profile: {
              height: null, // cm
              weight: null, // kg
              weightGoal: null, // kg
              weightHistory: [], // [{ date, weight }]
            }
          };

          await writeUsers(users);

          // Create session
          const token = generateSessionToken();
          const sessions = await readSessions();
          sessions[token] = { userId, expires: Date.now() + 30 * 24 * 60 * 60 * 1000 }; // 30 days
          await writeSessions(sessions);

          const response = Response.json({ ok: true, user: { username: body.username, profile: users[userId].profile } });
          response.headers.set("Set-Cookie", `session=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=${30*24*60*60}; Path=/`);
          return response;
        }

        if (action === "login") {
          const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
          if (!body?.username || !body?.password) {
            return Response.json({ error: "Username and password required" }, { status: 400 });
          }

          const users = await readUsers();
          const user = users[body.username.toLowerCase()];
          if (!user) {
            return Response.json({ error: "Invalid credentials" }, { status: 401 });
          }

          const valid = await verifyPassword(body.password, user.passwordHash, user.salt);
          if (!valid) {
            return Response.json({ error: "Invalid credentials" }, { status: 401 });
          }

          const token = generateSessionToken();
          const sessions = await readSessions();
          sessions[token] = { userId: body.username.toLowerCase(), expires: Date.now() + 30 * 24 * 60 * 60 * 1000 };
          await writeSessions(sessions);

          const response = Response.json({ ok: true, user: { username: user.username, profile: user.profile } });
          response.headers.set("Set-Cookie", `session=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=${30*24*60*60}; Path=/`);
          return response;
        }

        if (action === "logout") {
          const cookie = request.headers.get("cookie") || "";
          const match = cookie.match(/session=([^;]+)/);
          if (match) {
            const sessions = await readSessions();
            delete sessions[match[1]];
            await writeSessions(sessions);
          }
          const response = Response.json({ ok: true });
          response.headers.set("Set-Cookie", "session=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/");
          return response;
        }

        if (action === "me") {
          const auth = await getUserFromSession(request);
          if (!auth) {
            return Response.json({ user: null });
          }
          return Response.json({ user: { username: auth.user.username, profile: auth.user.profile } });
        }

        if (action === "update-profile") {
          const auth = await getUserFromSession(request);
          if (!auth) {
            return Response.json({ error: "Not authenticated" }, { status: 401 });
          }

          const body = (await request.json().catch(() => null)) as { profile?: any } | null;
          if (!body?.profile) {
            return Response.json({ error: "Profile data required" }, { status: 400 });
          }

          const users = await readUsers();
          users[auth.userId].profile = { ...users[auth.userId].profile, ...body.profile };
          await writeUsers(users);

          return Response.json({ ok: true, profile: users[auth.userId].profile });
        }

        if (action === "add-weight") {
          const auth = await getUserFromSession(request);
          if (!auth) {
            return Response.json({ error: "Not authenticated" }, { status: 401 });
          }

          const body = (await request.json().catch(() => null)) as { weight: number; date?: string } | null;
          if (!body || typeof body.weight !== "number") {
            return Response.json({ error: "Weight required" }, { status: 400 });
          }

          const users = await readUsers();
          const profile = users[auth.userId].profile;
          const date = body.date || new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());

          profile.weight = body.weight;
          profile.weightHistory = profile.weightHistory || [];

          // Update or add entry for this date
          const existingIdx = profile.weightHistory.findIndex((e: any) => e.date === date);
          if (existingIdx >= 0) {
            profile.weightHistory[existingIdx].weight = body.weight;
          } else {
            profile.weightHistory.push({ date, weight: body.weight });
          }

          // Sort by date
          profile.weightHistory.sort((a: any, b: any) => a.date.localeCompare(b.date));

          await writeUsers(users);
          return Response.json({ ok: true, profile });
        }

        return Response.json({ error: "Invalid action" }, { status: 400 });
      },

      // GET /api/auth?action=me - Get current user
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const action = url.searchParams.get("action") || "me";

        if (action === "me") {
          const auth = await getUserFromSession(request);
          if (!auth) {
            return Response.json({ user: null });
          }
          return Response.json({ user: { username: auth.user.username, profile: auth.user.profile } });
        }

        return Response.json({ error: "Invalid action" }, { status: 400 });
      },
    },
  },
});