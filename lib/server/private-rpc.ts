import { createHash, createHmac } from "node:crypto";
import { checkRateLimit } from "./rate-limit";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const reply = (status: number, data: object = {}) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export function privateRpcRequest(request: Request) {
  const url = process.env.HOTSEAT_SUPABASE_URL;
  const key = process.env.HOTSEAT_SUPABASE_KEY;
  const secret = process.env.HOTSEAT_SYNC_GATEWAY;
  if (!url || !key || !secret) return reply(503);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) return reply(403);
  return { url, key, secret };
}

export function protectedRpc(request: Request, operation: "hotseat_dashboard" | "hotseat_recovery") {
  const context = privateRpcRequest(request);
  if (context instanceof Response) return context;
  const { url, key, secret } = context;
  const limit = operation === "hotseat_dashboard" ? 256 : 135000;
  if (Number(request.headers.get("content-length")) > limit) return reply(413);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  try { checkRateLimit(operation + ":" + ip, 30); } catch { return reply(429); }
  const tag = (value: string) => createHmac("sha256", secret).update(value).digest("hex");
  return {
    tag,
    async run(scope: string, body: object) {
      const res = await fetch(new URL("/rest/v1/rpc/" + operation, url), {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
        headers: { apikey: key, "Content-Type": "application/json", "x-hotseat-gateway": secret,
          "x-hotseat-owner": tag(scope) },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error("Service unavailable");
      return res.json();
    },
  };
}
