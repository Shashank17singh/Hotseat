import { build } from "esbuild";
import { mkdir, copyFile } from "node:fs/promises";

const outdir = "public/lab/v1";
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: ["scripts/lab/javascript.mjs", "scripts/lab/sql.mjs"],
  outdir, platform: "browser", format: "esm", minify: true, bundle: true,
  external: ["fs", "path", "crypto", "node:*"],
});
await copyFile("node_modules/sql.js/dist/sql-wasm-browser.wasm", outdir + "/sql-wasm-browser.wasm");
for (const name of ["quickjs-emscripten-core", "@jitl/quickjs-singlefile-browser-release-sync", "sql.js"]) {
  await copyFile("node_modules/" + name + "/LICENSE", outdir + "/" + name.split("/").pop() + "-license.txt");
}

await build({
  entryPoints: ["scripts/offline-round.tsx"], outfile: outdir + "/offline.js",
  platform: "browser", bundle: true, minify: true, jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
