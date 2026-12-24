import test from "node:test";
import assert from "node:assert/strict";
import {
  ROAD_MODES,
  buildMotorcycleRouteRequest,
  parseRoadMode,
  parseRouteLocations,
} from "../lib/valhalla.js";

const locations = [
  { lat: 35.7073, lon: 139.9591 },
  { lat: 35.7016, lon: 139.9853 },
];

test("default road mode avoids highways and tolls", () => {
  assert.equal(parseRoadMode(undefined), "local");
  const req = buildMotorcycleRouteRequest(locations);
  assert.equal(req.costing, "motorcycle");
  assert.equal(req.costing_options.motorcycle.use_highways, 0.0);
  assert.equal(req.costing_options.motorcycle.use_tolls, 0.0);
  assert.equal(req.costing_options.motorcycle.use_trails, 0.0);
  assert.equal(req.language, "ja-JP");
  assert.equal(req.units, "kilometers");
});

test("express road mode allows highways and tolls for 155cc", () => {
  assert.equal(parseRoadMode("express"), "express");
  assert.deepEqual(ROAD_MODES.express, {
    use_highways: 0.8,
    use_tolls: 1.0,
    use_trails: 0.0,
  });
  const parsed = parseRouteLocations({ locations, roadMode: "express" });
  assert.equal(parsed.roadMode, "express");
  const req = buildMotorcycleRouteRequest(parsed.locations, parsed.roadMode);
  assert.equal(req.costing_options.motorcycle.use_highways, 0.8);
  assert.equal(req.costing_options.motorcycle.use_tolls, 1.0);
});

test("unknown road mode is rejected", () => {
  assert.equal(parseRoadMode("car"), null);
  const parsed = parseRouteLocations({ locations, roadMode: "car" });
  assert.equal(parsed.error, "高速・有料道路の指定が不正です。");
});
