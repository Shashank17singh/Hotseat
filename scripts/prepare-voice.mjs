// Serve a pinned, integrity-checked voice from the app origin. No third party sees interview text.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";

const root = "public/voice/v1";
const revision = "c2b1dd7607a2198483a7373a4d861e6663cc1c7c";
const source = `https://huggingface.co/sulabhkatiyar/indic-tiny-tts-english/resolve/${revision}`;
const assets = {
  "config.json": "73cfcb310c4074b35a8315050d366fbc169ecefb85be3bcfae9901b09298e1f9",
  "onnx/text_encoder.onnx": "e2e6f4cac08a0b4f8a39e4306df42066930b90fbce27a70453aaa68f91c74873",
  "onnx/flow_decoder.onnx": "5b6a911751f8dfd8e01feb05ae281c4bfde7cb6df2e90ae7870b3685dc582d05",
  "onnx/vocoder.onnx": "44d36238a761750447038895ab194e2378f6f4ba2c2d089a4766fa52810ef353",
};
const hash = (data) => createHash("sha256").update(data).digest("hex");

async function prepare([path, expected]) {
  const target = `${root}/${basename(path)}`;
  const current = await readFile(target).catch(() => null);
  if (current && hash(current) === expected) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`${source}/${path}`, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (hash(bytes) !== expected) throw new Error("SHA-256 mismatch");
      await writeFile(target, bytes);
      return;
    } catch (error) {
      if (attempt === 2) throw new Error(`Failed to prepare ${path}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
}

await mkdir(root, { recursive: true });
await Promise.all(Object.entries(assets).map(prepare));
const dist = "node_modules/onnxruntime-web/dist";
await copyFile(`${dist}/ort.wasm.bundle.min.mjs`, `${root}/ort.mjs`);
await copyFile(`${dist}/ort-wasm-simd-threaded.wasm`, `${root}/ort.wasm`);
// Expose fft.js in the module worker without a global or a third-party script host.
const fft = await readFile("node_modules/fft.js/lib/fft.js", "utf8");
await writeFile(`${root}/fft.mjs`, fft.replace("module.exports = FFT;", "export default FFT;"));
console.log("Prepared Hotseat English (India) voice.");
