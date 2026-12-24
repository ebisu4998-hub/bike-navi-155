import test from "node:test";
import assert from "node:assert/strict";
import { decodePolyline6 } from "../lib/polyline.js";
import {
  DEFAULT_VALHALLA_BASE_URL,
  MOTORCYCLE_COSTING,
  VALHALLA_CLIENT_ID,
} from "../lib/valhalla.js";

const START = { lat: 35.7073, lon: 139.9591 };
const END = { lat: 35.7016, lon: 139.9853 };

test("live Valhalla motorcycle route between Nishi-Funabashi and Funabashi", async () => {
  const response = await fetch(`${DEFAULT_VALHALLA_BASE_URL}/route`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Client-Id": VALHALLA_CLIENT_ID,
    },
    body: JSON.stringify({
      locations: [START, END],
      ...MOTORCYCLE_COSTING,
    }),
  });
  assert.equal(response.ok, true, `Valhalla HTTP ${response.status}`);
  const payload = await response.json();
  assert.ok(payload.trip, "trip missing");
  assert.equal(payload.trip.summary.has_highway, false);
  const shape = payload.trip.legs[0].shape;
  const line = decodePolyline6(shape);
  const [startLon, startLat] = line.coordinates[0];
  const [endLon, endLat] = line.coordinates.at(-1);
  assert.ok(Math.abs(startLat - START.lat) < 0.01);
  assert.ok(Math.abs(startLon - START.lon) < 0.01);
  assert.ok(Math.abs(endLat - END.lat) < 0.01);
  assert.ok(Math.abs(endLon - END.lon) < 0.01);
  assert.ok(payload.trip.summary.length > 0.5);
  assert.ok(payload.trip.legs[0].maneuvers.length > 0);
  assert.match(payload.trip.legs[0].maneuvers[0].instruction, /方向|です|進/);
});
