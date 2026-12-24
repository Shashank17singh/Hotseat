import { readFile,writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import init from "sql.js";
import { javascript, samples, sql, probes } from "./lab/exercises.mjs";

const SQL = await init();
const rows = [];
for (const [kind,id,title,topic,prompt,hint,solve] of javascript) {
  const outputs = [...samples[kind],...probes[id]??[]].map(input=>solve(structuredClone(input)));
  assert(outputs.every(v=>v!==undefined && (!Array.isArray(v)||v.length<=100)));
  assert(new Set(outputs.map(x=>JSON.stringify(x))).size>1,id);
  rows.push({id,kind,title,topic,prompt,hint,outputs});
}
for (const [id,title,topic,prompt,hint,query] of sql) {
  const outputs = [...samples.shop,...probes[id]??[]].map(input=>{
    const db = new SQL.Database();
    try {
      db.run(input);
      db.run("PRAGMA query_only=ON");
      return db.exec(query)[0]?.values ?? [];
    } finally {db.close();}
  });
  assert(new Set(outputs.map(x=>JSON.stringify(x))).size>1,id);
  rows.push({id,kind:"shop",title,topic,prompt,hint,outputs});
}
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
for (const row of rows) {
  const frequencies = new Map();
  for (const value of row.outputs) {
    const key = JSON.stringify(value);
    frequencies.set(key,(frequencies.get(key) ?? 0)+1);
  }
  assert(Math.max(...frequencies.values())/row.outputs.length < 0.6, row.id+" has an overrepresented output");
}
const output = '{"probes":'+JSON.stringify(probes)+',"samples":' +JSON.stringify(samples)+',"rows":[\n'+rows.map(row=>JSON.stringify(row)).join(",\n")+"\n]}\n";
const path = new URL("../lib/exercises.json",import.meta.url);
if (process.argv.includes("--check")) {
  const stored = await readFile(path, "utf8");
  assert.equal(stored.replaceAll("\r\n", "\n"), output, "Regenerate with node scripts/build-bank.mjs");
}
else await writeFile(path,output);
console.log(rows.length+" exercises verified against reference solutions");
