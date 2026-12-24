import { hasServerKey, isMock, sharedCloudEnabled } from "@/lib/server/llm";

export const dynamic = "force-dynamic";

export function GET() {
  const local = !isMock() && Boolean(process.env.HOTSEAT_LOCAL_MODEL?.trim());
  const transcription = isMock() || (!local && sharedCloudEnabled() && Boolean(process.env.GROQ_API_KEY?.trim()));
  const revision=process.env.VERCEL_GIT_COMMIT_SHA;
  return Response.json({ revision:revision&&/^[a-f0-9]{40}$/.test(revision)?revision:undefined,serverKey: hasServerKey(), mock: isMock(), local, transcription });
}
