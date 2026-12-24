import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "node_modules", "maplibre-gl", "dist");
const out = join(root, "public", "vendor");

if (!existsSync(dist)) {
  console.warn("maplibre-gl is not installed yet; skip vendor copy");
  process.exit(0);
}

mkdirSync(out, { recursive: true });
copyFileSync(join(dist, "maplibre-gl.js"), join(out, "maplibre-gl.js"));
copyFileSync(join(dist, "maplibre-gl.css"), join(out, "maplibre-gl.css"));
console.log("copied maplibre-gl vendor files");
