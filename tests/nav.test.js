import test from "node:test";
import assert from "node:assert/strict";
import {
  beginReroute,
  cardinalJa,
  createOffRouteTracker,
  createRerouteController,
  distanceToPolylineMeters,
  finishReroute,
  formatHeading,
  isUsableGpsFix,
  maneuverProgress,
  normalizeHeading,
  projectToPolyline,
  shortestAngleDelta,
  smoothHeading,
  updateOffRouteTracker,
} from "../lib/nav.js";

test("formats Japanese 8-point headings", () => {
  assert.equal(cardinalJa(0), "北");
  assert.equal(cardinalJa(45), "北東");
  assert.equal(cardinalJa(90), "東");
  assert.equal(cardinalJa(135), "南東");
  assert.equal(cardinalJa(180), "南");
  assert.equal(cardinalJa(225), "南西");
  assert.equal(cardinalJa(270), "西");
  assert.equal(cardinalJa(315), "北西");
  assert.equal(formatHeading(45), "北東 45°");
});

test("smooths heading across the 359 to 0 wrap", () => {
  assert.equal(normalizeHeading(-10), 350);
  assert.equal(shortestAngleDelta(350, 10), 20);
  const smoothed = smoothHeading(350, 10, 0.5);
  assert.ok(smoothed > 350 || smoothed < 10);
  assert.ok(Math.abs(shortestAngleDelta(350, smoothed) - 10) < 0.001);
});

test("measures distance from a point to a Kanto polyline", () => {
  const line = [
    [139.9591, 35.7073],
    [139.9700, 35.7040],
    [139.9853, 35.7016],
  ];
  const onRoute = { lat: 35.7073, lon: 139.9591 };
  const nearby = { lat: 35.70755, lon: 139.9591 };
  const far = { lat: 35.72, lon: 139.9591 };
  assert.ok(distanceToPolylineMeters(onRoute, line) < 2);
  assert.ok(distanceToPolylineMeters(nearby, line) < 40);
  assert.ok(distanceToPolylineMeters(far, line) > 50);
  const projected = projectToPolyline(nearby, line);
  assert.ok(projected.remainingM > 1000);
});

test("uses perpendicular distance to a segment, not the nearest vertex", () => {
  const line = [
    [139.9590, 35.7070],
    [139.9690, 35.7070],
  ];
  const mid = { lat: 35.70736, lon: 139.9640 };
  const segmentDistance = distanceToPolylineMeters(mid, line);
  const vertexDistance = Math.min(
    Math.hypot((mid.lat - 35.7070) * 111320, (mid.lon - 139.9590) * 111320 * Math.cos((35.707 * Math.PI) / 180)),
    Math.hypot((mid.lat - 35.7070) * 111320, (mid.lon - 139.9690) * 111320 * Math.cos((35.707 * Math.PI) / 180)),
  );
  assert.ok(segmentDistance > 30 && segmentDistance < 50);
  assert.ok(vertexDistance > 400);
  assert.ok(segmentDistance < vertexDistance / 5);
});

test("keeps ordinary motorcycle GPS accuracy and ignores only extreme glitches", () => {
  assert.equal(isUsableGpsFix(18), true);
  assert.equal(isUsableGpsFix(45), true);
  assert.equal(isUsableGpsFix(80), true);
  assert.equal(isUsableGpsFix(81), false);
});

test("detects off-route after consecutive far updates", () => {
  let tracker = createOffRouteTracker();
  let result = updateOffRouteTracker(tracker, 12, 1000);
  assert.equal(result.shouldReroute, false);
  tracker = result.tracker;
  result = updateOffRouteTracker(tracker, 42, 2000);
  assert.equal(result.offRoute, true);
  assert.equal(result.shouldReroute, false);
  tracker = result.tracker;
  result = updateOffRouteTracker(tracker, 44, 2600);
  assert.equal(result.shouldReroute, true);
});

test("enforces reroute cooldown and always clears the lock after failure", () => {
  let controller = createRerouteController({ cooldownMs: 9000 });
  let started = beginReroute(controller, 1000);
  assert.equal(started.started, true);
  controller = started.controller;
  const busy = beginReroute(controller, 1500);
  assert.equal(busy.started, false);
  assert.equal(busy.reason, "busy");
  controller = finishReroute(controller);
  assert.equal(controller.rerouting, false);
  const cooled = beginReroute(controller, 4000);
  assert.equal(cooled.started, false);
  assert.equal(cooled.reason, "cooldown");
  const manual = beginReroute(controller, 4000, { manual: true });
  assert.equal(manual.started, true);
  controller = finishReroute(manual.controller);
  assert.equal(controller.rerouting, false);
  const later = beginReroute(controller, 14000);
  assert.equal(later.started, true);
});

test("advances maneuvers from distance along the route", () => {
  const coordinates = [
    [139.9591, 35.7073],
    [139.9620, 35.7065],
    [139.9660, 35.7050],
    [139.9700, 35.7035],
  ];
  const maneuvers = [
    { instruction: "南東方向です。", begin_shape_index: 0, end_shape_index: 1, type: 3 },
    { instruction: "左方向です。", begin_shape_index: 1, end_shape_index: 2, type: 15 },
    { instruction: "目的地に到着しました。", begin_shape_index: 2, end_shape_index: 3, type: 4 },
  ];
  const start = maneuverProgress(maneuvers, coordinates, 0);
  assert.equal(start.index, 0);
  assert.equal(start.nextIndex, 1);
  assert.ok(start.distanceToNextM > 50);
  const later = maneuverProgress(maneuvers, coordinates, start.distanceToNextM + 20);
  assert.ok(later.index >= 1);
});
