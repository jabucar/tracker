import { createFileRoute } from "@tanstack/react-router";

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

async function readUsers(): Promise<Record<string, { password: string }>> {
  if (!GH_TOKEN) return {};
  try {
    const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, { headers: await gistHeaders() });
    if (!res.ok) return {};
    const gist = await res.json() as { files: Record<string, { content: string } | null> };
    const file = gist.files["users.json"];
    let users: Record<string, { password: string }> = {};
    if (file?.content) {
      try { users = JSON.parse(file.content); } catch { users = {}; }
    }
    if (!users["jakov"]) {
      users["jakov"] = { password: "vokaj9999" };
      await fetch(`https://api.github.com/gists/${GIST_ID}`, {
        method: "PATCH",
        headers: await gistHeaders(),
        body: JSON.stringify({ files: { "users.json": { content: JSON.stringify(users) } } }),
      });
    }
    return users;
  } catch {
    return {};
  }
}

async function writeUsers(users: Record<string, { password: string }>): Promise<void> {
  if (!GH_TOKEN) return;
  await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: await gistHeaders(),
    body: JSON.stringify({ files: { "users.json": { content: JSON.stringify(users) } } }),
  });
}

export const Route = createFileRoute("/api/auth")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const action = url.searchParams.get("action") || "login";
        const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
        if (!body?.username || !body?.password) {
          return Response.json({ error: "Username and password required" }, { status: 400 });
        }

        const users = await readUsers();

        if (action === "register") {
          if (users[body.username.toLowerCase()]) {
            return Response.json({ error: "Username already exists" }, { status: 409 });
          }
          users[body.username.toLowerCase()] = { password: body.password };
          await writeUsers(users);
          return Response.json({ ok: true });
        }

        if (action === "login") {
          const user = users[body.username.toLowerCase()];
          if (!user || user.password !== body.password) {
            return Response.json({ error: "Invalid credentials" }, { status: 401 });
          }
          return Response.json({ ok: true, username: body.username.toLowerCase() });
        }

        return Response.json({ error: "Invalid action" }, { status: 400 });
      },
    },
  },
});