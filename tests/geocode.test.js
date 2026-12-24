import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGeocodeQueries,
  geocodeJapaneseQuery,
  normalizeJapaneseAddress,
  parseGsiResults,
} from "../lib/geocode.js";

test("normalizes pasted Japanese delivery addresses", () => {
  const raw = "〒100-0005　東京都千代田区丸の内１－９－１　○○ビル３０２";
  const normalized = normalizeJapaneseAddress(raw);
  assert.equal(normalized.includes("〒"), false);
  assert.equal(normalized.includes("100"), false);
  assert.match(normalized, /丸の内1-9-1/);
  assert.match(normalized, /ビル302/);
});

test("builds trimmed fallback queries for apartment suffixes", () => {
  const queries = buildGeocodeQueries("東京都千代田区丸の内1-8-1 ○○ビル302");
  assert.equal(queries[0], "東京都千代田区丸の内1-8-1 ○○ビル302");
  assert.ok(queries.some((q) => q.includes("1-8-1") && !q.includes("ビル")));
});

test("rejects an empty geocode query", async () => {
  const result = await geocodeJapaneseQuery("   ");
  assert.equal(result.status, 400);
});

test("parses GSI address features", () => {
  const results = parseGsiResults([
    {
      geometry: { coordinates: [139.767125, 35.681236] },
      properties: { title: "東京都千代田区丸の内一丁目９番" },
    },
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].source, "gsi");
  assert.ok(Math.abs(results[0].lat - 35.681236) < 1e-6);
});
