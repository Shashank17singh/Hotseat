// Indic Tiny TTS English, adapted for a single browser worker. See /voice/NOTICE.txt.
import { env, InferenceSession, Tensor } from "./v1/ort.mjs";
import FFT from "./v1/fft.mjs";

const root = new URL("./v1/", import.meta.url);
const cacheName = "hotseat-voice-v1";
const sizes = { "ort.wasm": 14848852, "text_encoder.onnx": 17692766, "flow_decoder.onnx": 19169253, "vocoder.onnx": 54150036 };
const totalBytes = Object.values(sizes).reduce((a, b) => a + b, 0);
let loaded = 0;
let lastPercent = 0;

function advance(count) {
  loaded += count;
  const progress = Math.min(99, Math.floor(100 * loaded / totalBytes));
  if (progress > lastPercent) self.postMessage({ progress });
  lastPercent = progress;
}

async function asset(name) {
  const url = new URL(name, root).href;
  let cache;
  try { cache = await caches.open(cacheName); } catch { /* Private browsing can disable Cache Storage. */ }
  let response = await cache?.match(url).catch(() => undefined);
  const hit = Boolean(response);
  response ??= await fetch(url, { credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error("Voice download failed");
  const expected = sizes[name];
  let bytes;
  if (expected && response.body) {
    // Read directly into the graph buffer, updating progress even on a slow connection.
    bytes = new Uint8Array(expected);
    const reader = response.body.getReader();
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes.set(value, offset);
      offset += value.byteLength;
      advance(value.byteLength);
    }
    if (offset !== expected) throw new Error("Incomplete voice asset");
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
    if (expected) advance(bytes.byteLength);
  }
  if (!hit && cache) await cache.put(url, new Response(bytes)).catch(() => undefined);
  return bytes;
}

async function load() {
  env.wasm.numThreads = 1;
  env.wasm.wasmBinary = await asset("ort.wasm");
  const cfg = JSON.parse(new TextDecoder().decode(await asset("config.json")));
  const session = async (name) => InferenceSession.create(await asset(name + ".onnx"), {
    executionProviders: ["wasm"], enableCpuMemArena: false,
  });
  // Load the three graphs sequentially to limit peak memory on phones.
  const encoder = await session("text_encoder");
  const decoder = await session("flow_decoder");
  const vocoder = await session("vocoder");
  return { cfg, encoder, decoder, vocoder };
}

const int = (values, dims = [1]) => new Tensor("int64", BigInt64Array.from(values, BigInt), dims);
const floats = (values, dims) => new Tensor("float32", values, dims);

async function synthesize({ cfg, encoder, decoder, vocoder }, text, speed) {
  const { ids, synthesis, mel_stats: [mean, deviation] } = cfg;
  const speaker = cfg.voices.female;
  const tokens = [0];
  for (const letter of text) {
    const index = cfg.vocab.symbols.indexOf("c:" + letter);
    if (index >= 2) tokens.push(index, 0);
  }
  if (tokens.length < 3 || tokens.length > 512) throw new Error("Invalid voice input");
  const { mu_x, logw, cond } = await encoder.run({
    tokens: int(tokens, [1, tokens.length]), token_lengths: int([tokens.length]),
    language: int([ids.language]), speaker: int([ids.speakers[speaker]]), style: int([ids.styles[synthesis.style]]),
  });

  // Expand each token to its predicted duration, padding to the decoder's two-frame stride.
  let end = 0;
  const ends = logw.data.map((w) => end += Math.ceil(Math.exp(w)) * synthesis.length_scale[speaker] / speed);
  const frames = Math.floor(end);
  if (!(frames > 1 && frames <= 2400)) throw new Error("Unexpected voice duration");
  const padded = frames + frames % 2;
  const channels = mu_x.dims[1];
  const dims = [1, channels, padded];
  const expanded = new Float32Array(channels * padded);
  for (let f = 0, token = 0; f < frames; f++) {
    while (token + 1 < ends.length && f >= ends[token]) token++;
    for (let c = 0; c < channels; c++) expanded[c * padded + f] = mu_x.data[c * tokens.length + token];
  }
  const mu = floats(expanded, dims);
  const mask = floats(new Float32Array(padded).fill(1, 0, frames), [1, 1, padded]);
  const samples = new Float32Array(expanded.length);
  for (let i = 0; i < samples.length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - Math.random())) * synthesis.temperature;
    const angle = 2 * Math.PI * Math.random();
    samples[i] = r * Math.cos(angle);
    samples[i + 1] = r * Math.sin(angle);
  }
  const steps = synthesis.n_timesteps;
  for (let i = 0; i < steps; i++) {
    const { v } = await decoder.run({ x: floats(samples, dims), mask, mu, t: floats([i / steps], [1]), cond });
    for (let j = 0; j < samples.length; j++) samples[j] += v.data[j] / steps;
  }
  const mel = new Float32Array(channels * frames);
  for (let c = 0; c < channels; c++) {
    for (let f = 0; f < frames; f++) mel[c * frames + f] = samples[c * padded + f] * deviation + mean;
  }
  const { real, imag } = await vocoder.run({ mel: floats(mel, [1, channels, frames]) });
  return waveform(real.data, imag.data, frames, cfg.vocoder.head);
}

// Invert the Vocos spectrum using a periodic Hann window and centered overlap-add.
function waveform(real, imag, frames, { n_fft: size, hop_length: hop }) {
  const fft = new FFT(size);
  const spectrum = fft.createComplexArray();
  const frame = fft.createComplexArray();
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
  const audio = new Float32Array((frames - 1) * hop);
  const weight = new Float32Array(audio.length);
  for (let f = 0; f < frames; f++) {
    for (let bin = 0; bin <= size / 2; bin++) {
      spectrum[2 * bin] = real[bin * frames + f];
      spectrum[2 * bin + 1] = imag[bin * frames + f];
    }
    fft.completeSpectrum(spectrum);
    fft.inverseTransform(frame, spectrum);
    for (let j = 0; j < size; j++) {
      const k = f * hop + j - size / 2;
      if (k < 0 || k >= audio.length) continue;
      audio[k] += frame[2 * j] * window[j];
      weight[k] += window[j] ** 2;
    }
  }
  let peak = 0;
  for (let i = 0; i < audio.length; i++) {
    audio[i] = Math.min(1, Math.max(-1, audio[i] / weight[i]));
    peak = Math.max(peak, Math.abs(audio[i]));
  }
  if (!(peak > 0.001)) throw new Error("No speech generated");
  return audio;
}

let model;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      model = await load();
      self.postMessage({ ready: true });
    } else {
      const audio = await synthesize(model, data.text, data.rate);
      self.postMessage({ id: data.id, audio, sampleRate: model.cfg.sample_rate }, [audio.buffer]);
    }
  } catch (error) {
    self.postMessage({ id: data.id, failed: true, reason: error.name });
  }
};
