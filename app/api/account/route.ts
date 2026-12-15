import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";

const hex = z.string().regex(/^[a-f0-9]{64}$/);
const fields = { username: z.string().regex(/^[a-z0-9_]{3,32}$/), proof: hex };
const packet = z.string().min(40).max(2048).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const bodySchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("login"), ...fields }),
  z.strictObject({ op: z.literal("register"), ...fields, vault: packet.min(64), owner: hex, initial: packet }),
]);

const reply = (status: number, vault?: string) => Response.json(vault ? { vault } : {},
  { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const url = process.env.HOTSEAT_SUPABASE_URL;
  const key = process.env.HOTSEAT_SUPABASE_KEY;
  const secret = process.env.HOTSEAT_SYNC_GATEWAY;
  if (!url || !key || !secret) return reply(503);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")) return reply(403);
  if (Number(request.headers.get("content-length")) > 5200) return reply(413);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const data = parsed.data;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  try {
    checkRateLimit("accounts:" + ip, 50);
    if (data.op === "register") checkRateLimit("register:" + ip, 8);
  } catch { return reply(429); }
  const tag = (input: string) => createHmac("sha256", secret).update(input).digest("hex");
  try {
    const response = await fetch(new URL("/rest/v1/rpc/hotseat_account", url), {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { apikey: key, "Content-Type": "application/json", "x-hotseat-gateway": secret,
        "x-hotseat-owner": tag("account:" + data.username) },
      body: JSON.stringify({
        secret_tag: tag("verify:" + data.username + ":" + data.proof),
        ...(data.op === "register" ? { new_vault: data.vault, initial_copy: data.initial,
          new_owner: createHash("sha256").update(data.owner).digest("hex") } : {}),
      }),
    });
    if (!response.ok) return reply(503);
    const result = await response.json();
    if (result?.state === "unavailable") return reply(409);
    if (result?.state === "denied") return reply(401);
    return result?.state === "ok" && packet.safeParse(result.vault).success ? reply(200, result.vault) : reply(503);
  } catch { return reply(503); }
}
