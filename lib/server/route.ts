import { ZodError } from "zod";
import { AI_PROVIDERS, keyProblem, PROVIDER_HEADER } from "../ai-access";
import type { PersonalKey } from "../ai-access";
import { ApiError } from "./errors";
import { checkRateLimit } from "./rate-limit";

const DEFAULT_HOURLY_LIMIT = 60;

type Context = { apiKey?: PersonalKey };

function personalKey(headers: Headers): PersonalKey | undefined {
  const selected = headers.get(PROVIDER_HEADER);
  const groq = headers.get(AI_PROVIDERS.groq.header);
  const gemini = headers.get(AI_PROVIDERS.gemini.header);
  // Missing headers must never silently switch a personal request to shared billing.
  if (groq === null && gemini === null) {
    if (selected === "shared") return;
    throw new ApiError("no_key", "No personal key received. Reload Hotseat or check your key in Settings.");
  }
  if (groq !== null && gemini !== null) throw new ApiError("invalid", "Choose one AI provider.");
  const result: PersonalKey = groq !== null
    ? { provider: "groq", key: groq.trim() }
    : { provider: "gemini", key: gemini?.trim() ?? "" };
  if (selected !== null && selected !== result.provider) {
    throw new ApiError("invalid", "The personal key does not match the selected provider.");
  }
  const problem = keyProblem(result);
  if (problem) throw new ApiError("invalid", problem);
  return result;
}

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export function aiRoute(handler: (request: Request, context: Context) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      const apiKey = personalKey(request.headers);
      // A visitor's own key spends their quota, so only the shared key is limited.
      if (!apiKey) {
        checkRateLimit(clientIp(request), Number(process.env.RATE_LIMIT_PER_HOUR) || DEFAULT_HOURLY_LIMIT);
      }
      return Response.json(await handler(request, { apiKey }));
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json(error.toBody(), { status: error.status });
      }
      if (error instanceof ZodError || error instanceof SyntaxError) {
        const invalid = new ApiError("invalid", "The request was not valid.");
        return Response.json(invalid.toBody(), { status: invalid.status });
      }
      console.error("Unhandled API error:", error instanceof Error ? error.name : "unknown");
      const unknown = new ApiError("unknown", "Something went wrong on the server.");
      return Response.json(unknown.toBody(), { status: unknown.status });
    }
  };
}
