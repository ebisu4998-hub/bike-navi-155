import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("manifest has the required Bike Navi 155 PWA fields", () => {
  const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"));
  assert.equal(manifest.name, "Bike Navi 155");
  assert.equal(manifest.short_name, "BikeNavi");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.ok(manifest.theme_color);
  assert.ok(manifest.background_color);
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192"));
  assert.ok(sizes.includes("512x512"));
});
