// Joining, resetting a password and deleting an account.
// These three need the secret key, so they run here on the server and never in the app.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const url = Deno.env.get("SUPABASE_URL")!;
const secret = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); if (k.default) return k.default as string; } catch { /* fall through */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
})();
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json", "Cache-Control": "no-store" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

class Say extends Error { constructor(public code: string, msg: string) { super(msg); } }
async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, { args });
  if (error) { if (error.code === "P0001") throw new Say(error.hint ?? "bad", error.message); console.error(fn, error.code, error.message); throw new Error("db"); }
  return data;
}
async function ip(req: Request) {
  const raw = (req.headers.get("x-forwarded-for") ?? "?").split(",")[0].trim();
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw + secret));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
function password(v: unknown) {
  const p = typeof v === "string" ? v : "";
  if (p.length < 8) throw new Say("password", "Your password needs at least 8 characters.");
  if (p.length > 72) throw new Say("password", "That password is too long. Use 72 characters or fewer.");
  if (/^(password\d*|12345678\d*|qwerty\w*|wotcha\w*|(.)\2+)$/i.test(p)) throw new Say("password", "That password is too easy to guess. Pick another one.");
  return p;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return out({ error: "Not found" }, 404);
  try {
    if (Number(req.headers.get("content-length") ?? 0) > 5000) throw new Say("bad", "That's too much at once.");
    const b = await req.json().catch(() => ({}));

    if (b.do === "delete") {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) throw new Say("signed_out", "Please sign in again.");
      const id = data.user.id;
      const { files } = await rpc("srv_files", { id });
      for (let i = 0; i < files.length; i += 100) { const r = await db.storage.from("photos").remove(files.slice(i, i + 100)); if (r.error) throw r.error; }
      const r = await db.auth.admin.deleteUser(id);
      if (r.error) throw r.error;
      return out({ ok: true });
    }

    if (!["check", "join", "reset"].includes(b.do)) throw new Say("bad", "Not found");
    await rpc("srv_try", { ip: await ip(req) });
    const code = str(b.code, 20);
    if (b.do === "check") return out(await rpc("srv_invite", { code }));

    const email = str(b.email, 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Say("email", "That email doesn't look right.");
    const pw = password(b.password);

    if (b.do === "reset") {
      const { id } = await rpc("srv_reset", { email, code });
      const r = await db.auth.admin.updateUserById(id, { password: pw });
      if (r.error) throw r.error;
      return out({ ok: true });
    }

    const name = str(b.name, 24), dob = str(b.dob, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(Date.parse(dob)) || new Date(dob).toISOString().slice(0, 10) !== dob) throw new Say("dob", "Check your date of birth.");
    if (b.agree !== true) throw new Say("bad", "You need to agree to the house rules to join.");
    await rpc("srv_invite", { code, email, dob });
    const made = await db.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (made.error) {
      if (/already|exists|registered/i.test(made.error.message)) throw new Say("email", "That email already has an account. Sign in instead.");
      throw made.error;
    }
    try { await rpc("srv_join", { id: made.data.user.id, code, name, dob }); }
    catch (e) { await db.auth.admin.deleteUser(made.data.user.id); throw e; }
    return out({ ok: true });
  } catch (e) {
    if (e instanceof Say) return out({ error: e.message, code: e.code }, 400);
    console.error(e instanceof Error ? e.message : e);
    return out({ error: "Something went wrong at our end. Please try again.", code: "server" }, 500);
  }
});
