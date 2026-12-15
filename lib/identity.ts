export const DEVICE = "hotseat.sync.v1";
export type Account = { name: string; username: string; code: string; space: string };

export function account(): Account | null {
  try {
    const raw = localStorage.getItem(DEVICE);
    if (!raw?.startsWith("{")) return null;
    const a = JSON.parse(raw);
    return typeof a.name === "string" && typeof a.username === "string" &&
      /^[0-9a-f-]{36}$/.test(a.space) && /^hs1_[\w-]{43}$/.test(a.code) ? a : null;
  } catch { return null; }
}

// Scope the stores for the lifetime of this page. A change of account reloads it.
export const space = account()?.space ?? "";
export function scoped(key: string) { return space ? key + "." + space : key; }
export const sameSpace = () => space === (account()?.space ?? "");
