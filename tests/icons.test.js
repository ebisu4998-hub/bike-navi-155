import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function readPngSize(path) {
  const buf = readFileSync(path);
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

test("PWA icons are valid PNG files of the required sizes", () => {
  const icon192 = readPngSize("public/icon-192.png");
  const icon512 = readPngSize("public/icon-512.png");
  assert.equal(icon192.width, 192);
  assert.equal(icon192.height, 192);
  assert.equal(icon512.width, 512);
  assert.equal(icon512.height, 512);
  assert.ok(icon192.bytes > 500);
  assert.ok(icon512.bytes > 1000);
});
