import test from "node:test";
import assert from "node:assert/strict";
import { geocodeJapaneseQuery } from "../lib/geocode.js";

test("live geocode resolves a Marunouchi street address", async () => {
  const result = await geocodeJapaneseQuery("東京都千代田区丸の内1-9-1");
  assert.equal(result.error, undefined);
  assert.ok(result.results.length >= 1);
  const hit = result.results[0];
  assert.ok(Math.abs(hit.lat - 35.681) < 0.02);
  assert.ok(Math.abs(hit.lon - 139.767) < 0.02);
});

test("live geocode resolves a pasted apartment address", async () => {
  const result = await geocodeJapaneseQuery(
    "〒100-0005 東京都千代田区丸の内1-8-1 ○○ビル302",
  );
  assert.equal(result.error, undefined);
  assert.ok(result.results.length >= 1);
  const hit = result.results[0];
  assert.ok(hit.lat > 35.66 && hit.lat < 35.70);
  assert.ok(hit.lon > 139.75 && hit.lon < 139.79);
});
