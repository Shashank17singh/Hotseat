import { gzipSync, brotliCompressSync, constants } from "node:zlib";
// Serve a pinned, integrity-checked voice from the app origin. No third party sees interview text.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const root = "public/voice/v2";
const assets = JSON.parse(await readFile(new URL("./voice-assets.json", import.meta.url), "utf8"));
const hash = (data) => createHash("sha256").update(data).digest("hex");

async function prepare([path, { url, sha256: expected }]) {
  const target = `${root}/${path}`;
  const current = await readFile(target).catch(() => null);
  if (current && hash(current) === expected) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (hash(bytes) !== expected) throw new Error("SHA-256 mismatch");
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      return;
    } catch (error) {
      if (attempt === 2) throw new Error(`Failed to prepare ${path}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
}

// Limit simultaneous downloads on small build hosts.
const queue = Object.entries(assets);
await Promise.all(Array.from({ length: 5 }, async () => {
  while (queue.length) await prepare(queue.shift());
}));

// Ship smaller byte-identical runtimes on hosts that do not compress Wasm.
const binaries = Object.keys(assets).filter((path) => /\.(wasm|data)$/.test(path));
let saved = 0, smaller=0;
for (const path of binaries) {
  const raw = await readFile(root + "/" + path);
  const packed = gzipSync(raw, { level: 9 });
  await writeFile(root + "/" + path + ".gz", packed);
  const br = brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:9}});
  await writeFile(root + "/" + path + ".br", br);
  smaller+=packed.length-br.length;
  saved += raw.length - packed.length;
}
console.log("Brotli saves",smaller,"additional bytes versus gzip");
console.log("Voice runtime compression saves", saved, "bytes before HTTP compression.");
