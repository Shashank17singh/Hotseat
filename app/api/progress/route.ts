import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";

const proof = z.string().regex(/^[0-9a-f]{64}$/);
const ciphertext = z.string().min(40).max(131072).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const requestSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("load"), proof }),
  z.strictObject({ op: z.literal("create"), proof, ciphertext }),
  z.strictObject({ op: z.literal("replace"), proof, ciphertext, version: z.uuid() }),
  z.strictObject({ op: z.literal("delete"), proof }),
]);

function respond(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// A device proves possession of a random sync code. It sends a one-way
// digest, never the AES key. No Supabase admin key or shared Auth session.
export async function POST(request: Request) {
  const url = process.env.HOTSEAT_SUPABASE_URL;
  const key = process.env.HOTSEAT_SUPABASE_KEY;
  const gateway = process.env.HOTSEAT_SYNC_GATEWAY;
  if (!url || !key || !gateway) return respond({}, 503);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") return respond({}, 403);
  if (Number(request.headers.get("content-length")) > 132000) return respond({}, 413);
  const input = requestSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return respond({}, 400);
  const data = input.data;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  try {
    checkRateLimit("progress:" + ip, 180);
    if (data.op === "create") checkRateLimit("new-progress:" + ip, 8);
  } catch {
    return respond({}, 429);
  }
  const owner = createHash("sha256").update(data.proof).digest("hex");
  const base = new URL("/rest/v1/hotseat_progress", url);
  if (data.op !== "create") base.searchParams.set("owner_hash", "eq." + owner);
  if (data.op === "replace") base.searchParams.set("version", "eq." + data.version);
  base.searchParams.set("select", data.op === "load" ? "version,ciphertext" : "version");
  const changes = "ciphertext" in data ? { version: randomUUID(), ciphertext: data.ciphertext } : undefined;
  try {
    const response = await fetch(base, {
      method: { load: "GET", create: "POST", replace: "PATCH", delete: "DELETE" }[data.op],
      headers: {
        apikey: key, "x-hotseat-gateway": gateway, "x-hotseat-owner": owner,
        "Content-Type": "application/json", Prefer: "return=representation",
      },
      body: data.op === "create" ? JSON.stringify({ ...changes, owner_hash: owner }) : JSON.stringify(changes),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return respond({}, response.status === 409 ? 409 : 503);
    const [row] = await response.json();
    if (data.op === "delete") return respond({ deleted: true });
    if (!row) return respond({}, data.op === "replace" ? 409 : 404);
    return respond(data.op === "load" ? { version: row.version, ciphertext: row.ciphertext } : { version: row.version });
  } catch {
    return respond({}, 503);
  }
}
