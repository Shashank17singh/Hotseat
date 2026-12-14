export const PROVIDER_HEADER = "x-hotseat-provider";
export const AI_PROVIDERS = {
  groq: { name: "Groq", label: "Groq", header: "x-groq-key", keys: "https://console.groq.com/keys" },
  gemini: { name: "Gemini", label: "Google Gemini", header: "x-gemini-key", keys: "https://aistudio.google.com/apikey" },
  openai: { name: "OpenAI", label: "OpenAI (GPT)", header: "x-openai-key", keys: "https://platform.openai.com/api-keys" },
  anthropic: { name: "Claude", label: "Anthropic (Claude)", header: "x-anthropic-key", keys: "https://platform.claude.com/settings/keys" },
} as const;

export type AIProvider = keyof typeof AI_PROVIDERS;
export type PersonalKey = { provider: AIProvider; key: string };
export type ConnectionResult = { provider: AIProvider; model: string };
export const PROVIDER_IDS = Object.keys(AI_PROVIDERS) as AIProvider[];

export function isAIProvider(value: unknown): value is AIProvider {
  return typeof value === "string" && Object.hasOwn(AI_PROVIDERS, value);
}

// Only Groq accepts recorded answers in Hotseat. All other personal providers receive text.
export function usesBrowserCaptions(provider?: AIProvider) {
  return provider !== undefined && provider !== "groq";
}

function likelyProvider(key: string): AIProvider | undefined {
  if (key.startsWith("gsk_")) return "groq";
  if (/^(AIza|AQ\.)/.test(key)) return "gemini";
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-")) return "openai";
}

export function keyProblem({ provider, key }: PersonalKey) {
  if (!key) return `Enter your ${AI_PROVIDERS[provider].name} API key.`;
  if (!/^[a-zA-Z0-9_.-]{1,512}$/.test(key)) return "Enter one API key without spaces, quotes or a variable name.";
  const likely = likelyProvider(key);
  if (likely && likely !== provider) {
    const name = AI_PROVIDERS[likely].name;
    return `This looks like ${likely === "openai" ? "an" : "a"} ${name} key. Choose ${name} or enter your ${AI_PROVIDERS[provider].name} key.`;
  }
}
