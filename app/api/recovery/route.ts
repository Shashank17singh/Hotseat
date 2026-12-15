import { z } from "zod";
import { digest, protectedRpc, reply } from "@/lib/server/private-rpc";

const hex = z.string().regex(/^[a-f0-9]{64}$/);
const common = { username: z.string().regex(/^[a-z0-9_]{3,32}$/), token: hex };
const packet = z.string().min(40).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const envelope = packet.min(64).max(2048);
const schema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("issue"), ...common, proof: hex, owner: hex, box: envelope }),
  z.strictObject({ op: z.literal("open"), ...common }),
  z.strictObject({ op: z.literal("reset"), ...common, proof: hex, owner: hex,
    version: z.uuid(), copy: packet.max(131072), vault: envelope }),
]);

export async function POST(request: Request) {
  const rpc = protectedRpc(request, "hotseat_recovery");
  if (rpc instanceof Response) return rpc;
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400);
  const data = input.data;
  const { username, token, op } = data;
  const auth = op === "open" ? {} : {
    verifier: rpc.tag("verify:" + username + ":" + data.proof), owner: digest(data.owner),
  };
  try {
    const result = await rpc.run("account:" + username, {
      action_name: op, token_tag: rpc.tag("recover:" + username + ":" + token),
      args: op === "issue" ? { ...auth, box: data.box } : op === "open" ? {} :
        { ...auth, vault: data.vault, version: data.version, copy: data.copy },
    });
    if (result?.state === "denied") return reply(401);
    if (result?.state === "conflict") return reply(409);
    if (result?.state !== "ok") return reply(503);
    if (op === "open") return reply(200, { box: envelope.parse(result.box) });
    if (op === "issue") return reply(200, { expires: z.iso.datetime({offset:true}).parse(result.expires) });
    return reply(200);
  } catch { return reply(503); }
}
