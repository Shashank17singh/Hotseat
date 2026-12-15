import { z } from "zod";
import { digest, protectedRpc, reply } from "@/lib/server/private-rpc";

const count = z.number().int().nonnegative();
const snapshot = z.object({
  accounts: count, protected: count, groups: count, bytes: count,
  daily: z.array(z.object({ day: z.iso.date(), registrations: count, writes: count, resets: count })).length(30),
});
export type Snapshot = z.infer<typeof snapshot>;

export async function POST(request: Request) {
  const rpc = protectedRpc(request, "hotseat_dashboard");
  if (rpc instanceof Response) return rpc;
  const input = z.strictObject({ code: z.string().regex(/^[a-f0-9]{32}$/) })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400);
  try {
    const data = await rpc.run("dashboard", { ticket: digest(input.data.code) });
    return data === null ? reply(401) : reply(200, snapshot.parse(data));
  } catch { return reply(503); }
}
