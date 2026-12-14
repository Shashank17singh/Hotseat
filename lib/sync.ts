"use client";

import { recentSummaries, summariesSchema, type Summary } from "./summaries";

const DEVICE = "hotseat.sync.v1";
const ISSUE = "hotseat.sync.issue";
const encoder = new TextEncoder();
const missing = "This code has no saved progress. Check the code or disconnect this browser.";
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

async function send(proof: string, op: string, fields?: { ciphertext: string; version?: string }) {
  const response = await fetch("/api/progress", {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
    body: JSON.stringify({ proof, op, ...fields }), cache: "no-store", signal: AbortSignal.timeout(12000),
  }).catch(() => { throw Error(offline); });
  if (response.status === 404) throw Error(missing);
  if (response.status === 409) throw new Conflict("Another device just synced. Please retry.");
  if (response.status === 429) throw Error("Too many sync requests. Try again later.");
  if (!response.ok) throw Error(offline);
  return response.json();
}

async function read(code: string) {
  const { proof, key } = await credentials(code);
  const { ciphertext, version } = await send(proof, "load");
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
  return currentCode() === code ? rows : [];
}

export function updateProgress(updates: Summary[], remove?: string) {
  const code = currentCode();
  if (!code) return Promise.resolve();
  return ordered(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (currentCode() !== code) return;
      const { key, proof, rows, version } = await read(code);
      const ciphertext = await seal(key, [...rows.filter((row) => row.id !== remove), ...updates]);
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

// Saving locally must not depend on a network request. An offline device can
// manually republish its summaries in Settings. Deletions are retried explicitly.
export function publish(summary: Summary) {
  void updateProgress([summary]).catch(() => {
    try { if (currentCode()) localStorage.setItem(ISSUE, offline); } catch { /* local-only */ }
  });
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
