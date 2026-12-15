import { randomBytes } from "node:crypto";

export const dynamic = "force-dynamic";
let cached: { checkedAt: number; ok: boolean } | undefined;
let pending: Promise<boolean> | undefined;

// Verify the Hotseat gateway and table with an empty lookup, never a user's data.
async function probe() {
  const url = process.env.HOTSEAT_SUPABASE_URL;
  const key = process.env.HOTSEAT_SUPABASE_KEY;
  const secret = process.env.HOTSEAT_SYNC_GATEWAY;
  if (!url || !key || !secret) return false;
  const headers = { apikey: key, "x-hotseat-gateway": secret,
    "x-hotseat-owner": randomBytes(32).toString("hex"), "Content-Type": "application/json" };
  try {
    const res = await fetch(new URL("/rest/v1/rpc/hotseat_probe", url),
      { method: "POST", body: "{}", headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
    return res.ok && await res.json() === true;
  } catch { return false; }
}
export async function GET() {
  if (!cached || Date.now() - cached.checkedAt >= 60_000) {
    pending ??= probe();
    cached = { checkedAt: Date.now(), ok: await pending };
    pending = undefined;
    if (!cached.ok) console.warn("Hotseat progress table check failed.");
  }
  return Response.json({ sync: cached.ok ? "available" : "unavailable", checkedAt: cached.checkedAt },
    { status: cached.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
