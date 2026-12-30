"use client";

// Keep model weights in the worker and a bounded replay cache in memory only.
type Clip = { audio: Float32Array<ArrayBuffer>; sampleRate: number };
type Listener = (percent: number) => void;
type Pending = { finish: (clip?: Clip) => void };
const listeners = new Set<Listener>();
const requests = new Map<number, Pending>();
let worker: Worker | undefined;
const primed = new Map<string, Promise<Clip | undefined>>();
let loading: Promise<boolean> | undefined;
let completeLoad: ((ready: boolean) => void) | undefined;
let progress = 0;
let sequence = 0;
let context: AudioContext | undefined;
let loadTimer: number | undefined;
let idleTimer: number | undefined;
let renderTimer: number | undefined;

// The worker renders one phrase at a time. A queued phrase should get its
// full time budget once the previous phrase has finished on slower devices.
function watchRendering() {
  window.clearTimeout(renderTimer);
  if (requests.size) renderTimer = window.setTimeout(() => release(true), 60_000);
  else releaseWhenIdle();
}

function update(percent: number) {
  progress = percent;
  listeners.forEach((listener) => listener(percent));
}

function release(failed: boolean) {
  window.clearTimeout(loadTimer);
  window.clearTimeout(idleTimer);
  worker?.terminate();
  worker = undefined;
  primed.clear();
  completeLoad?.(false);
  completeLoad = undefined;
  loading = undefined;
  window.clearTimeout(renderTimer);
  for (const item of requests.values()) item.finish();
  requests.clear();
  update(failed ? -1 : 0);
}

function releaseWhenIdle() {
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    if (listeners.size) releaseWhenIdle();
    else release(false);
  }, 5 * 60_000);
}

export function prepareVoice(retry = false): Promise<boolean> {
  if (loading) return loading;
  if (progress < 0 && !retry) return Promise.resolve(false);
  if (typeof Worker === "undefined" || typeof AudioContext === "undefined") {
    update(-1);
    return Promise.resolve(false);
  }
  update(0);
  const ready = new Promise<boolean>((resolve) => { completeLoad = resolve; });
  loading = ready;
  try {
    const engine = new Worker("/voice/worker.mjs", { type: "module" });
    worker = engine;
    const fail = () => { if (engine === worker) release(true); };
    engine.onerror = fail;
    engine.onmessageerror = fail;
    engine.onmessage = ({ data }) => {
      if (engine !== worker) return;
      if (data.failed) return fail();
      if (typeof data.progress === "number") {
        window.clearTimeout(loadTimer);
        loadTimer = window.setTimeout(fail, 60_000);
        return update(data.progress);
      }
      if (data.ready) {
        window.clearTimeout(loadTimer);
        update(100);
        completeLoad?.(true);
        completeLoad = undefined;
        releaseWhenIdle();
        return;
      }
      const item = requests.get(data.id);
      if (!item) return;
      requests.delete(data.id);
      item.finish(data);
      watchRendering();
    };
    loadTimer = window.setTimeout(fail, 180_000);
    engine.postMessage({ type: "load" });
  } catch {
    release(true);
  }
  return ready;
}

export function watchVoice(listener: Listener) {
  listeners.add(listener);
  listener(progress);
  return () => { listeners.delete(listener); };
}

export function clearPrimed() { primed.clear(); }

export function skipVoiceDownload() {
  if (progress >= 0 && progress < 100) release(true);
}

export async function clearVoice() {
  release(false);
  if (context) void context.close().catch(() => undefined);
  context = undefined;
  if ("caches" in window) await Promise.all(["hotseat-voice-v1", "hotseat-voice-v2"].map((name) => caches.delete(name).catch(() => undefined)));
}

// Call synchronously in the button handler so mobile browsers allow audio after async inference.
export function enableVoiceAudio() {
  try {
    if (!context || context.state === "closed") context = new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => undefined);
    return context;
  } catch {
    return undefined;
  }
}

function render(text: string, rate: number) {
  return new Promise<Clip | undefined>((finish) => {
    if (!worker || progress !== 100) return finish(undefined);
    const id = ++sequence;
    window.clearTimeout(idleTimer);
    requests.set(id, { finish });
    if (requests.size === 1) watchRendering();
    worker.postMessage({ id, text, rate });
  });
}

const digits = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function numberName(raw: string): string {
  const n = Number(raw);
  if (raw.length > 7 || (raw.length > 1 && raw.startsWith("0"))) return [...raw].map((v) => digits[+v]).join(" ");
  if (n < 20) return digits[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + digits[n % 10] : "");
  const base = n >= 100000 ? 100000 : n >= 1000 ? 1000 : 100;
  const unit = base === 100000 ? " lakh" : base === 1000 ? " thousand" : " hundred";
  return numberName(String(Math.floor(n / base))) + unit + (n % base ? " " + numberName(String(n % base)) : "");
}

// Speak code in the order it appears. Keep the original text for subtitles.
const operators: Record<string, string> = {
  "===": "strictly equals", "!==": "strictly not equal to", "==": "double equals",
  "!=": "not equal to", "<=": "less than or equal to", ">=": "greater than or equal to",
  "<": "less than", ">": "greater than", "=": "equals", "++": "plus plus", "--": "minus minus",
  "&&": "logical and", "||": "logical or", "=>": "arrow", "+": "plus", "*": "star",
};
export function voiceChunks(sentence: string) {
  const text = sentence
    .replace(/\bO\(\s*1\s*\)/gi, "constant time")
    .replace(/\bO\(\s*n\s*log\s*n\s*\)/gi, "big O of n log n")
    .replace(/\bO\(\s*log\s*n\s*\)/gi, "big O of log n")
    .replace(/\bO\(\s*n\s*\^\s*2\s*\)/gi, "big O of n squared")
    .replace(/\bO\(\s*n\s*\)/gi, "big O of n")
    .replace(/\bNode\.js\b/gi, "Node J S").replace(/\bNext\.js\b/gi, "Next J S")
    .replace(/\bPostgreSQL\b/gi, "Postgres Q L").replace(/\bMySQL\b/gi, "My S Q L")
    .replace(/\b(EC2|S3|IPv4|IPv6)\b/gi, word => [...word.toUpperCase()].join(" "))
    .replace(/\bCI\/CD\b/gi, "C I and C D").replace(/\bHCLTech\b/gi, "H C L Tech")
    .replace(/\b(\d+)\s*(ms|GB|MB|KB)\b/g, (_, n, unit: string) =>
      n + " " + ({ ms: "milliseconds", GB: "gigabytes", MB: "megabytes", KB: "kilobytes" }[unit]))
    .replace(/\bO\(n²\)/gi, "big O of n squared").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\bC\+\+/gi, "C plus plus").replace(/\bC#/gi, "C sharp")
    .replace(/\bCOUNT\s*\(\s*\*\s*\)/gi, "count star")
    .replace(/===|!==|==|!=|<=|>=|\+\+|--|&&|\|\||=>|[<>=+*]/g, (op) => " " + operators[op] + " ")
    .replace(/&/g, " and ").replace(/%/g, " percent ").replace(/₹/g, " rupees ")
    .replace(/(\d),(?=\d)/g, "$1").replace(/(\d)\.(\d+)/g, (_, whole, fraction: string) =>
      whole + " point " + [...fraction].map(d => digits[+d]).join(" "))
    .replace(/\d+/g, (n) => " " + numberName(n) + " ")
    .replace(/\b[A-Z]{2,5}\b/g, (word) => /^(STAR|REST|NASA|JSON)$/.test(word) ? word : [...word].join(" "))
    .replace(/[^a-zA-Z .,?!'"():;’“”– - -]/g, " ").replace(/\s+/g, " ").replace(/ +([.,?!])/g, "$1").trim();
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > 100) {
    const clause = rest.slice(0, 101).search(/[,;:!?] (?=[^,;:!?]*$)/);
    const boundary = clause >= 44 ? clause + 1 : rest.lastIndexOf(" ", 100);
    const end = boundary > 0 ? boundary : 100;
    chunks.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks.filter((chunk) => /[a-z]/i.test(chunk));
}

// Share work between prefetch, live playback and replay. Never persist question audio.
function phrase(text: string, rate: number) {
  const key = rate + ":" + text;
  const cached = primed.get(key);
  if (cached) primed.delete(key);
  const clip = cached ?? render(text, rate);
  primed.set(key, clip);
  if (primed.size > 8) primed.delete(primed.keys().next().value!);
  void clip.then(value => {
    if (!value && primed.get(key) === clip) primed.delete(key);
  });
  return clip;
}

export function primeGreeting(sentence: string, rate: number) {
  const [text] = voiceChunks(sentence);
  if (text && progress === 100) void phrase(text, rate);
}

function play(audio: AudioContext, clip: Clip, signal: AbortSignal) {
  return new Promise<boolean>((finish) => {
    if (signal.aborted || audio.state !== "running") return finish(false);
    const buffer = audio.createBuffer(1, clip.audio.length, clip.sampleRate);
    buffer.copyToChannel(clip.audio, 0);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    const stop = () => { source.stop(); done(false); };
    const timer = window.setTimeout(stop, 3000 + buffer.duration * 1000);
    function done(played: boolean) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      source.onended = null;
      source.disconnect();
      finish(played);
    }
    source.onended = () => done(true);
    signal.addEventListener("abort", stop, { once: true });
    source.start();
  });
}

export async function speakIndian(
  sentences: string[], rate: number, signal: AbortSignal, onSentence?: (sentence: string) => void,
) {
  const audio = enableVoiceAudio();
  if (!audio || !await prepareVoice() || signal.aborted) return 0;
  const chunks = sentences.flatMap((sentence, index) => voiceChunks(sentence).map((text) => ({ text, index })));
  if (!chunks.length) return 0;
  let upcoming = phrase(chunks[0].text, rate);
  for (let i = 0; i < chunks.length; i++) {
    const clip = await upcoming;
    const { index } = chunks[i];
    if (!signal.aborted && audio.state === "suspended") {
      await Promise.race([audio.resume().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 850))]);
    }
    if (signal.aborted || !clip || audio.state !== "running") return index;
    if (i === 0 || chunks[i - 1].index !== index) onSentence?.(sentences[index]);
    const playing = play(audio, clip, signal);
    // Produce the next phrase while this one plays.
    if (i + 1 < chunks.length) upcoming = phrase(chunks[i + 1].text, rate);
    if (!await playing) return index;
  }
  return sentences.length;
}
