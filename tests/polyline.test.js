import test from "node:test";
import assert from "node:assert/strict";
import { decodePolyline6, encodePolyline6 } from "../lib/polyline.js";

const KANTO_POINTS = [
  [139.959, 35.707], // Nishi-Funabashi
  [139.9591, 35.7073],
  [139.9853, 35.7016], // Funabashi Station
  [139.7671, 35.6812], // Tokyo Station
];

test("polyline6 round-trips Kanto coordinates", () => {
  const encoded = encodePolyline6(KANTO_POINTS);
  const geojson = decodePolyline6(encoded);
  assert.equal(geojson.type, "LineString");
  assert.equal(geojson.coordinates.length, KANTO_POINTS.length);
  geojson.coordinates.forEach(([lon, lat], i) => {
    assert.ok(Math.abs(lon - KANTO_POINTS[i][0]) < 1e-6, `lon mismatch at ${i}`);
    assert.ok(Math.abs(lat - KANTO_POINTS[i][1]) < 1e-6, `lat mismatch at ${i}`);
    assert.ok(lon > 139 && lon < 141, "longitude should be in Kanto");
    assert.ok(lat > 35 && lat < 36.5, "latitude should be in Kanto");
  });
});

test("polyline6 uses 1e6 precision, not 1e5", () => {
  const line = decodePolyline6(
    encodePolyline6([
      [139.959, 35.707],
      [139.96, 35.708],
    ]),
  );
  assert.equal(line.coordinates[0][0], 139.959);
  assert.equal(line.coordinates[0][1], 35.707);
  // Decoding the same digits with 1e5 would place the point far outside Japan.
  assert.ok(line.coordinates[0][0] < 180);
  assert.ok(line.coordinates[0][1] < 90);
});

test("Funabashi station pair stays in Kanto after decode", () => {
  const encoded = encodePolyline6([
    [139.9591, 35.7073],
    [139.97, 35.704],
    [139.9853, 35.7016],
  ]);
  const { coordinates } = decodePolyline6(encoded);
  const [startLon, startLat] = coordinates[0];
  const [endLon, endLat] = coordinates.at(-1);
  assert.ok(Math.abs(startLat - 35.7073) < 1e-6);
  assert.ok(Math.abs(startLon - 139.9591) < 1e-6);
  assert.ok(Math.abs(endLat - 35.7016) < 1e-6);
  assert.ok(Math.abs(endLon - 139.9853) < 1e-6);
});
