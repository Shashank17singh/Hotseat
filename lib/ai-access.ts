export const PROVIDER_HEADER = "x-hotseat-provider";
export const AI_PROVIDERS = {
  groq: { name: "Groq", header: "x-groq-key", keys: "https://console.groq.com/keys" },
  gemini: { name: "Gemini", header: "x-gemini-key", keys: "https://aistudio.google.com/apikey" },
} as const;

export type AIProvider = keyof typeof AI_PROVIDERS;
export type PersonalKey = { provider: AIProvider; key: string };
export type ConnectionResult = { provider: AIProvider; model: string };

export function keyProblem({ provider, key }: PersonalKey) {
  if (!key) return `Enter your ${AI_PROVIDERS[provider].name} API key.`;
  if (!/^[a-zA-Z0-9_.-]{1,512}$/.test(key)) return "Enter one API key without spaces, quotes or a variable name.";
  if (provider === "gemini" && key.startsWith("gsk_")) return "This looks like a Groq key. Choose Groq or enter a Gemini key.";
  if (provider === "groq" && /^(AIza|AQ\.)/.test(key)) return "This looks like a Google key. Choose Gemini or enter a Groq key.";
}
