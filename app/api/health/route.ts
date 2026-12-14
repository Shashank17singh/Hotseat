import { hasServerKey, isMock, sharedCloudEnabled } from "@/lib/server/llm";

export const dynamic = "force-dynamic";

export function GET() {
  const local = !isMock() && Boolean(process.env.HOTSEAT_LOCAL_MODEL?.trim());
  const transcription = isMock() || (!local && sharedCloudEnabled() && Boolean(process.env.GROQ_API_KEY?.trim()));
  return Response.json({ serverKey: hasServerKey(), mock: isMock(), local, transcription });
}
