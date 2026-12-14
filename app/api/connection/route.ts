import { testConnection } from "@/lib/server/llm";
import { aiRoute } from "@/lib/server/route";

export const maxDuration = 60;

export const POST = aiRoute(async (_, { apiKey }) => testConnection(apiKey));
