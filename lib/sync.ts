"use client";

import { recentSummaries, summariesSchema, type Summary } from "./summaries";

const DEVICE = "hotseat.sync.v1";
const ISSUE = "hotseat.sync.issue";
const RETRY = "hotseat.retry.";
export const syncChanged = "hotseat-sync-changed";
const encoder = new TextEncoder();
const missing = "This code has no saved progress. Check the code or connect a new one.";
const offline = "Could not sync. Your local practice is still available. Try again when connected.";

function encode(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function decode(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

export function newCode() {
  return "hs1_" + encode(crypto.getRandomValues(new Uint8Array(32))).slice(0, -1)
    .replaceAll("+", "-").replaceAll("/", "_");
}

export function currentCode(): string | null {
  try { return localStorage.getItem(DEVICE); } catch { return null; }
}

export function lastSyncIssue() {
  try { return localStorage.getItem(ISSUE); } catch { return null; }
}

export function disconnect() {
  localStorage.removeItem(DEVICE);
  localStorage.removeItem(ISSUE);
  for (const key of Object.keys(localStorage)) if (key.startsWith(RETRY)) localStorage.removeItem(key);
  window.dispatchEvent(new Event(syncChanged));
}

async function credentials(code: string) {
  if (!/^hs1_[\w-]{43}$/.test(code)) throw Error("Paste the complete Hotseat sync code.");
  const raw = decode(code.slice(4).replaceAll("-", "+").replaceAll("_", "/") + "=");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  const proof = Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join("");
  return { key, proof };
}

async function seal(key: CryptoKey, rows: Summary[]) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = recentSummaries(rows);
  // Fit the newest entries within the free storage budget, including Unicode.
  let bytes = encoder.encode(JSON.stringify(summariesSchema.parse(data)));
  while (bytes.length > 98000) {
    data.pop();
    bytes = encoder.encode(JSON.stringify(data));
  }
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const packet = new Uint8Array(iv.length + encrypted.length);
  packet.set(iv);
  packet.set(encrypted, iv.length);
  return encode(packet);
}

class Conflict extends Error {}
class Missing extends Error {}

async function send(proof: string, op: string, fields?: { ciphertext: string; version?: string }) {
  // Allow a slow first connection during pairing. Background sync can retry sooner.
  const pairing = op === "create" || (op === "load" && !currentCode());
  const response = await fetch("/api/progress", {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
    body: JSON.stringify({ proof, op, ...fields }), cache: "no-store",
    signal: AbortSignal.timeout(pairing ? 25_000 : 12_000),
  }).catch(() => { throw Error(offline); });
  if (response.status === 404) throw new Missing(missing);
  if (response.status === 409) throw new Conflict("Another device just synced. Please retry.");
  if (response.status === 429) throw Error("Too many sync requests. Try again later.");
  if (!response.ok) throw Error(offline);
  return response.json();
}

async function read(code: string) {
  const { proof, key } = await credentials(code);
  const { ciphertext, version } = await send(proof, "load").catch((error) => {
    if (error instanceof Missing && currentCode() === code) {
      disconnect();
      localStorage.setItem(ISSUE, "The synced copy was deleted. This browser is disconnected. Local practice is still available.");
      window.dispatchEvent(new Event(syncChanged));
    }
    throw error;
  });
  try {
    const packet = decode(ciphertext);
    const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: packet.slice(0, 12) }, key, packet.slice(12));
    const rows = summariesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    return { rows, version, key, proof };
  } catch {
    throw Error("Could not verify this copy. No data was replaced.");
  }
}

let queue = Promise.resolve();
function ordered<T>(work: () => Promise<T>) {
  const job = queue.then(work);
  queue = job.then(() => undefined, () => undefined);
  return job;
}

export function connect(code: string, initial?: Summary[]) {
  return ordered(async () => {
    if (currentCode()) throw Error("Disconnect this device before pairing again.");
    if (initial) {
      const { key, proof } = await credentials(code);
      const ciphertext = await seal(key, initial);
      localStorage.setItem(DEVICE, code);
      try { await send(proof, "create", { ciphertext }); }
      catch (error) { disconnect(); throw error; }
    } else {
      await read(code);
      localStorage.setItem(DEVICE, code);
    }
    localStorage.removeItem(ISSUE);
  });
}

export async function syncedProgress(): Promise<Summary[]> {
  const code = currentCode();
  if (!code) return [];
  await queue;
  const { rows } = await read(code);
  return currentCode() === code ? rows.filter((row) => {
    const action = localStorage.getItem(RETRY + row.id);
    return !action || JSON.parse(action).action !== "delete";
  }) : [];
}

export function updateProgress(updates: Summary[], removals: string[] = []) {
  const code = currentCode();
  if (!code) return Promise.resolve();
  return ordered(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (currentCode() !== code) return;
      const { key, proof, rows, version } = await read(code);
      const ciphertext = await seal(key, [...rows.filter((row) => !removals.includes(row.id)), ...updates]);
      if (currentCode() !== code) return;
      try {
        await send(proof, "replace", { version, ciphertext });
        return;
      } catch (error) {
        if (!(error instanceof Conflict) || attempt === 2) throw error;
      }
    }
  });
}

// Store only record IDs and actions. Rebuild summaries from IndexedDB on
// retry, and drop pending actions when this device leaves the sync group.
type PendingAction = Summary["kind"] | "delete";
export function scheduleSync(id: string, action: PendingAction) {
  if (!currentCode()) return;
  try {
    localStorage.setItem(RETRY + id, JSON.stringify({ action, revision: crypto.randomUUID() }));
    window.dispatchEvent(new Event("hotseat-resync"));
  } catch {
    try { localStorage.setItem(ISSUE, offline); } catch { /* Local-only mode. */ }
  }
}

export async function flushProgress(lookup: (id: string, action: PendingAction) => Promise<Summary | undefined>) {
  const code = currentCode();
  if (!code) return true;
  const entries = Object.keys(localStorage).filter((key) => key.startsWith(RETRY))
    .map((key) => ({ key, value: localStorage.getItem(key), id: key.slice(RETRY.length) }));
  if (!entries.length) return true;
  try {
    const updates: Summary[] = [];
    const removals: string[] = [];
    for (const { id, value } of entries) {
      if (!value) continue;
      const { action } = JSON.parse(value);
      if (action === "delete") removals.push(id);
      else {
        const row = await lookup(id, action);
        if (row) updates.push(row);
      }
    }
    if (currentCode() !== code) return true;
    await updateProgress(updates, removals);
    if (currentCode() !== code) return true;
    for (const { key, value } of entries) {
      if (localStorage.getItem(key) === value) localStorage.removeItem(key);
    }
    localStorage.removeItem(ISSUE);
    return true;
  } catch {
    if (currentCode() === code) localStorage.setItem(ISSUE, "Changes are saved locally. Hotseat will retry sync automatically.");
    return false;
  }
}

export async function syncDevice(rows: Summary[]) {
  await updateProgress(rows);
  localStorage.removeItem(ISSUE);
}

export function eraseCloud() {
  const code = currentCode();
  if (!code) return Promise.resolve();
  return ordered(async () => {
    const { proof } = await credentials(code);
    await send(proof, "delete");
    if (currentCode() === code) disconnect();
  });
}
