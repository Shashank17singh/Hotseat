// Mithi Edge, English (India). Only local model files are requested. All text
// processing and audio synthesis happen inside this short-lived worker.
import * as ort from "./v2/vendor/ort/ort.wasm.min.mjs";
import { MithiEngine } from "./v2/engine.mjs";
import { EspeakG2P } from "./v2/espeak_g2p.mjs";
import createEspeak from "./v2/vendor/espeak/espeak-ng.js";
import { loadPyodide } from "./v2/py/pyodide.mjs";

const root = new URL("./v2/", import.meta.url).href;
const cacheName = "hotseat-voice-v2";
const fetchFile = self.fetch.bind(self);
let loaded = 0;
let previous = 0;
function advance(count) {
  loaded += count;
  const progress = Math.min(97, Math.floor(loaded / 680000));
  if (progress > previous) self.postMessage({ progress });
  previous = progress;
}

// The runtime also fetches its own Wasm and language data. Give them the
// same versioned cache and origin restriction as the speech model.
self.fetch = async (input) => {
  const url = input instanceof Request ? input.url : new URL(input, root).href;
  if (!url.startsWith(root)) throw new Error("Unexpected voice resource");
  let cache;
  let hit;
  try {
    cache = await caches.open(cacheName);
    hit = await cache.match(url);
  } catch { /* Storage can be disabled. */ }
  const packed = !hit && /\.(wasm|data)$/.test(url);
  const options={credentials:"omit",redirect:"error"};
  // Let the browser decode Brotli in the network stack. Keep gzip for
  // hosting environments that do not serve the precompressed variant.
  let response=hit;
  if (packed && self.isSecureContext) {
    const br=await fetchFile(url+".br",options).catch(()=>null);
    if(br?.ok && br.headers.get("content-encoding")==="br") response=br;
    else await br?.body?.cancel().catch(()=>undefined);
  }
  response ||= await fetchFile(packed ? url + ".gz" : url, options);
  if (!response.ok) throw new Error("Incomplete voice download");
  let bytes = await new Response(response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) { advance(chunk.byteLength); controller.enqueue(chunk); },
  }))).arrayBuffer();
  if (packed) {
    const magic = new Uint8Array(bytes, 0, 2);
    if (magic[0] === 31 && magic[1] === 139) {
      bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    if (response.headers.get("content-encoding") !== "br") loaded += Math.max(0, bytes.byteLength - Number(response.headers.get("content-length") || bytes.byteLength));
  }
  const headers = { "Content-Type": url.endsWith(".wasm") ? "application/wasm" :
    response.headers.get("Content-Type") || "application/octet-stream" };
  if (!hit && cache) await cache.put(url, new Response(bytes, { headers })).catch(() => undefined);
  return new Response(bytes, { headers });
};

async function file(path) {
  const response = await fetch(root + path);
  if (path.endsWith(".json")) return response.json();
  let bytes = new Uint8Array(await response.arrayBuffer());
  // A CDN can transparently unpack gzip. Check the magic before inflating.
  if (path.endsWith(".gz") && bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return bytes;
}

async function frontend() {
  const [speech, py, common, english] = await Promise.all([
    createEspeak({ locateFile: (name) => root + "vendor/espeak/" + name }),
    loadPyodide({ indexURL: root + "py/", packages: ["regex"] }),
    file("mithi_py.zip"), file("mithi_en.zip"),
  ]);
  const es = new EspeakG2P(speech);
  py.registerJsModule("mithi_js", { phonemize: (text, voice) => es.phonemize(text, voice) });
  for (const zip of [common, english]) py.unpackArchive(zip, "zip", { extractDir: "/py" });
  return py;
}

async function load() {
  try { await caches.delete("hotseat-voice-v1"); } catch { /* Optional cache */ }
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = root + "vendor/ort/";
  const sessions = {};
  const files = { sessions };
  const graphs = ["bert", "decoder", "writer_kv", "writer_mem", "reader"];
  const data = ["depth.bin", "spiece.model", "old2new.npy", "depth.json", "voices.json", "mithi.json"];
  const [py] = await Promise.all([
    frontend(),
    ...graphs.map(async (name) => {
      const bytes = await file("onnx/" + name + ".onnx.gz");
      sessions[name] = await ort.InferenceSession.create(bytes, {
        executionProviders: ["wasm"], graphOptimizationLevel: "disabled",
      });
    }),
    ...data.map(async (name) => {
      files[name] = await file("onnx/" + name + (name.endsWith(".json") ? "" : ".gz"));
    }),
  ]);
  self.postMessage({ progress: 98 });
  py.FS.mkdirTree("/model/indic_encoder");
  for (const name of ["spiece.model", "old2new.npy"]) py.FS.writeFile("/model/indic_encoder/" + name, files[name]);
  py.runPython('import sys, logging\nsys.path.insert(0, "/py")\nlogging.disable(logging.CRITICAL)\nimport mithi_tts.web as W\nW.init("/model/indic_encoder")');
  const engine = new MithiEngine(ort, files, {});
  await engine.init();
  return { engine, process: py.globals.get("W").process };
}

async function render({ engine, process }, text, rate) {
  const pieces = JSON.parse(process(text, "en", engine.meta.inference.max_phonemes_per_piece));
  const fragments = [];
  for (const piece of pieces) {
    const { audio } = await engine.synthPiece(piece, "en", "ahana", { speed: rate });
    if (fragments.length) fragments.push(new Float32Array(3600));
    fragments.push(audio);
  }
  const audio = new Float32Array(fragments.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of fragments) {
    audio.set(part, offset);
    offset += part.length;
  }
  let peak = 0;
  for (const value of audio) peak = Math.max(peak, Math.abs(value));
  if (!(peak > 0.001)) throw new Error("No speech generated");
  const gain = Math.min(2, 0.95 / peak);
  for (let i = 0; i < audio.length; i++) audio[i] *= gain;
  // Smooth the edges at phrase boundaries to avoid sudden waveform jumps.
  const ramp = Math.min(120, Math.floor(audio.length / 2));
  for (let i = 0; i < ramp; i++) {
    audio[i] *= i / ramp;
    audio[audio.length - i - 1] *= i / ramp;
  }
  return audio;
}

let model;
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    if (data.type === "load") {
      model = await load();
      self.postMessage({ ready: true });
    } else {
      const audio = await render(model, data.text, data.rate);
      self.postMessage({ id: data.id, audio, sampleRate: 24000 }, [audio.buffer]);
    }
  }).catch((error) => self.postMessage({ id: data.id, failed: true, reason: error.name }));
};
