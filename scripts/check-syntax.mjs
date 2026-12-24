import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const roots = ["lib", "app", "public/js", "public/lib", "scripts", "tests"];
const files = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path);
    else if (/\.(js|mjs)$/.test(name) && !name.endsWith(".jsx")) files.push(path);
  }
}

for (const root of roots) walk(root);
files.push("next.config.mjs", "public/sw.js");

let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    console.error(result.stderr || `syntax error: ${file}`);
  }
}

JSON.parse(readFileSync("public/manifest.json", "utf8"));
if (failed) process.exit(1);
console.log(`syntax ok (${files.length} files)`);
