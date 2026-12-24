"use client";

import { packProgress, unpackProgress, type ReviewRows } from "./review-data";
import { recentSummaries, type Summary } from "./summaries";

import { account, DEVICE, sameSpace, type Account } from "./identity";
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
  try {
    if (!sameSpace()) return null;
    const raw = localStorage.getItem(DEVICE);
    return raw?.startsWith("{") ? account()?.code ?? null : raw;
  } catch { return null; }
}

export function lastSyncIssue() {
  try { return localStorage.getItem(ISSUE); } catch { return null; }
}

export function disconnect() {
  if (!sameSpace()) return;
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

async function seal(key: CryptoKey, rows: Summary[], reviews: ReviewRows = []) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = recentSummaries(rows);
  // Fit the newest entries within the free storage budget, including Unicode.
  let bytes = await packProgress(data, reviews);
  while (bytes.length > 98000) {
    data.pop();
    bytes = await packProgress(data, reviews);
  }
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const packet = new Uint8Array(iv.length + encrypted.length);
  packet.set(iv);
  packet.set(encrypted, iv.length);
  return encode(packet);
}

const backoff=(attempt:number)=>new Promise<void>(resolve=>setTimeout(resolve,70*(2**attempt)+Math.floor(Math.random()*50)));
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
      const signedIn = !!account();
      disconnect();
      if (signedIn) window.location.replace("/settings#account");
      localStorage.setItem(ISSUE, signedIn ? "The password changed or the account was deleted. Sign in again." : "The synced copy was deleted. This browser is disconnected. Local practice is still available.");
      window.dispatchEvent(new Event(syncChanged));
    }
    throw error;
  });
  try {
    const packet = decode(ciphertext);
    const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: packet.slice(0, 12) }, key, packet.slice(12));
    const { rows, reviews } = await unpackProgress(bytes);
    return { rows, reviews, version, key, proof };
  } catch {
    throw Error("Could not verify this copy. No data was replaced.");
  }
}

let queue = Promise.resolve();
function ordered<T>(work: () => Promise<T>) {
  // Coordinate independent tabs on the same origin as well as this tab's queue.
  // The server version still protects against writes from a second device.
  const job = queue.then(()=>typeof navigator!=="undefined" && navigator.locks ?
    navigator.locks.request("hotseat-progress",()=>work()) as Promise<T> : work());
  queue = job.then(() => undefined, () => undefined);
  return job;
}

export function connect(code: string, initial?: Summary[]) {
  return ordered(async () => {
    if (!sameSpace() || currentCode()) throw Error("Disconnect this device before pairing again.");
    if (initial) {
      const { key, proof } = await credentials(code);
      const ciphertext = await seal(key, initial);
      localStorage.setItem(DEVICE, code);
      try { await send(proof, "create", { ciphertext }); }
      catch (error) { disconnect(); throw error; }
    } else {
      await read(code);
      if (!sameSpace() || currentCode()) throw Error("The active device changed. Reload Settings.");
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
      const { key, proof, rows, reviews, version } = await read(code);
      const removed=new Set(removals);
      // A stale queue or manual sync must not republish a pending deletion.
      for (const row of updates) {
        const pending=localStorage.getItem(RETRY+row.id);
        if (pending&&JSON.parse(pending).action==="delete")removed.add(row.id);
      }
      const ciphertext = await seal(key, [...rows,...updates].filter(row=>!removed.has(row.id)), reviews);
      if (currentCode() !== code) return;
      try {
        await send(proof, "replace", { version, ciphertext });
        return;
      } catch (error) {
        if (!(error instanceof Conflict) || attempt === 2) throw error;
        await backoff(attempt);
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

// Derive independent login and wrapping keys. Only the login proof and
// encrypted account envelope travel to the account endpoint.
async function accountKeys(raw: string, password: string, recovery = false) {
  const username = raw.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(username)) throw Error("Use 3–32 letters, numbers or underscores.");
  if (password.length < 12 || password.length > 128) throw Error("Use a password of 12–128 characters.");
  if (!globalThis.crypto?.subtle) throw Error("Sign-in requires a secure browser connection.");
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = encoder.encode((recovery ? "hotseat-recovery-v1:" : "hotseat-account-v1:") + username);
  const bits = await crypto.subtle.deriveBits({name: "PBKDF2", salt, iterations: 600000, hash: "SHA-512"}, material, 512);
  const proof = Array.from(new Uint8Array(bits, 0, 32), (b) => b.toString(16).padStart(2, "0")).join("");
  const wrap = await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { username, proof, wrap, salt };
}

type Keys = Awaited<ReturnType<typeof accountKeys>>;

async function packProfile(user: Account, { wrap, salt }: Keys) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: salt }, wrap, encoder.encode(JSON.stringify(user)));
  return encode(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
}

async function unpackProfile(vault: string, { username, wrap, salt }: Keys) {
  try {
    const bytes = decode(vault);
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: salt }, wrap, bytes.slice(12));
    const profile: Account = JSON.parse(new TextDecoder().decode(data));
    if (profile.username !== username || !/^[0-9a-f-]{36}$/.test(profile.space) || !/^hs1_[\w-]{43}$/.test(profile.code)) throw Error();
    return profile;
  } catch { throw Error("Could not unlock this account. Your local practice is unchanged."); }
}

export async function signIn(raw: string, password: string, registerName?: string) {
  const keys = await accountKeys(raw, password);
  const { username, proof } = keys;
  let payload: object = { op: "login", username, proof };
  if (registerName !== undefined) {
    const name = registerName.trim();
    if (!name || name.length > 70) throw Error("Enter your name.");
    const code = newCode();
    const secret = await credentials(code);
    const user: Account = { name, username, code, space: crypto.randomUUID() };
    const vault = await packProfile(user, keys);
    payload = { op: "register", username, proof, vault, owner: secret.proof, initial: await seal(secret.key, []) };
  }
  return ordered(async () => {
    if (currentCode() || !sameSpace()) throw Error("Disconnect the current sync group before signing in.");
    const serverError = "Account service unavailable. Check your connection and try signing in again.";
    const res = await fetch("/api/account", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(25000),
    }).catch(() => { throw Error(serverError); });
    if (res.status === 409) throw Error("That username is unavailable. Try another or sign in.");
    if (res.status === 401) throw Error("Check your username and password. After five failed attempts, wait 15 minutes.");
    if (res.status === 429) throw Error("Too many attempts. Please try again later.");
    if (!res.ok) throw Error(serverError);
    const profile = await unpackProfile((await res.json()).vault, keys);
    if (currentCode() || !sameSpace()) throw Error("Your account changed in another tab. Reload and retry.");
    localStorage.removeItem(ISSUE);
    localStorage.setItem(DEVICE, JSON.stringify(profile));
  });
}

async function recoveryRequest(op: "issue" | "open" | "reset", fields: object) {
  const unavailable = "Could not confirm recovery. Check your connection. If you just reset your password, try signing in first.";
  const response = await fetch("/api/recovery", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...fields }),
    credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25000),
  }).catch(() => { throw Error(unavailable); });
  if (response.status === 401) throw Error(op === "issue" ? "Check your current password or sign in again." :
    "Check the username and recovery code. Codes expire after 180 days and work only once.");
  if (response.status === 409) throw Error("Your progress changed on another device. Try the reset again.");
  if (response.status === 429) throw Error("Too many attempts. Try again later.");
  if (!response.ok) throw Error(unavailable);
  return response.json();
}

export async function issueRecovery(password: string) {
  const user = account();
  if (!user || !sameSpace()) throw Error("Sign in again to create a code.");
  const { username } = user;
  const code = "hsr_" + newCode().slice(4);
  const auth = await accountKeys(username, password);
  const keys = await accountKeys(username, code, true);
  if (currentCode() !== user.code) throw Error("Account changed. Reload Settings.");
  const { expires } = await recoveryRequest("issue", {
    username, proof: auth.proof, token: keys.proof,
    owner: (await credentials(user.code)).proof, box: await packProfile(user, keys),
  });
  if (currentCode() !== user.code) throw Error("Account changed. Reload Settings.");
  return { code, expires: String(expires) };
}

export async function resetPassword(raw: string, recoveryCode: string, password: string) {
  if (currentCode() || !sameSpace()) throw Error("Sign out before resetting your password.");
  const code = recoveryCode.trim();
  if (!/^hsr_[\w-]{43}$/.test(code)) throw Error("Paste the complete recovery code.");
  const recovery = await accountKeys(raw, code, true);
  const { username, proof: token } = recovery;
  const auth = await accountKeys(username, password);
  const { box } = await recoveryRequest("open", { username, token });
  const previous = await unpackProfile(box, recovery);
  const { rows, reviews, version } = await read(previous.code);
  const user = { ...previous, code: newCode() };
  const next = await credentials(user.code);
  const copy = await seal(next.key, rows, reviews);
  const vault = await packProfile(user, auth);
  if (currentCode() || !sameSpace()) throw Error("Account changed. Reload Settings.");
  await recoveryRequest("reset", { username, token, proof: auth.proof, owner: next.proof, copy, version, vault });
}

// Only opted-in devices import reviews. Use the summary version to prevent lost
// updates when another device edits a bookmark or saves a course concurrently.
export function exchangeReviews(merge: (remote: ReviewRows) => ReviewRows, enabled: () => boolean) {
  const code = currentCode();
  if (!code || !account()) throw Error("Sign in to sync reviews.");
  return ordered(async () => {
    for (let attempt = 0; ; attempt++) {
      if (currentCode() !== code || !enabled()) throw Error("Review sync paused.");
      const { proof, key, rows, reviews, version } = await read(code);
      const combined = merge(reviews);
      if (JSON.stringify(reviews) === JSON.stringify(combined)) return combined;
      const ciphertext = await seal(key, rows, combined);
      // Leave room for new interview summaries even if a user writes long retries.
      if (ciphertext.length > 108000 && combined.length >= reviews.length &&
          JSON.stringify(combined).length > JSON.stringify(reviews).length) {
        throw Error("Review sync is full. Export your data and remove older reviews to continue.");
      }
      if (currentCode() !== code || !enabled()) throw Error("Review sync paused.");
      try {
        await send(proof, "replace", { ciphertext, version });
        return combined;
      } catch (error) {
        if (!(error instanceof Conflict) || attempt >= 2) throw error;
        await backoff(attempt);
      }
    }
  });
}

export async function cloudExport() {
  const code = currentCode();
  if (!code) return;
  await queue;
  const { rows, reviews } = await read(code);
  if (code !== currentCode()) throw Error("Account changed. Retry the export.");
  return { summaries: rows, reviews };
}
