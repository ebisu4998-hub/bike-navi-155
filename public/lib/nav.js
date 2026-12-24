/** Pure navigation helpers. Coordinates are { lat, lon } unless noted. */

export const CARDINALS_JA = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];

export function normalizeHeading(deg) {
  if (!Number.isFinite(deg)) return null;
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDelta(from, to) {
  const a = normalizeHeading(from);
  const b = normalizeHeading(to);
  if (a == null || b == null) return 0;
  return ((b - a + 540) % 360) - 180;
}

export function smoothHeading(prev, next, alpha = 0.28) {
  const target = normalizeHeading(next);
  if (target == null) return normalizeHeading(prev);
  const current = normalizeHeading(prev);
  if (current == null) return target;
  const mix = Math.min(1, Math.max(0, alpha));
  return normalizeHeading(current + shortestAngleDelta(current, target) * mix);
}

export function cardinalJa(deg) {
  const heading = normalizeHeading(deg);
  if (heading == null) return "--";
  return CARDINALS_JA[Math.round(heading / 45) % 8];
}

export function formatHeading(deg) {
  const heading = normalizeHeading(deg);
  if (heading == null) return "--";
  return `${cardinalJa(heading)} ${Math.round(heading)}°`;
}

export function haversineMeters(a, b) {
  const r = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

function toLocalMeters(origin, point) {
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  return {
    x: (point.lon - origin.lon) * mPerDegLon,
    y: (point.lat - origin.lat) * mPerDegLat,
  };
}

function coordToPoint(coord) {
  return { lon: coord[0], lat: coord[1] };
}

export function cumulativeDistances(coordinates) {
  const out = [0];
  for (let i = 1; i < coordinates.length; i++) {
    out.push(out[i - 1] + haversineMeters(coordToPoint(coordinates[i - 1]), coordToPoint(coordinates[i])));
  }
  return out;
}

export function projectToPolyline(point, coordinates) {
  if (!point || !Array.isArray(coordinates) || coordinates.length === 0) {
    return { distanceM: Infinity, distanceAlongM: 0, remainingM: 0, index: 0 };
  }
  if (coordinates.length === 1) {
    const only = coordToPoint(coordinates[0]);
    return {
      distanceM: haversineMeters(point, only),
      distanceAlongM: 0,
      remainingM: 0,
      index: 0,
    };
  }

  const cum = cumulativeDistances(coordinates);
  let best = {
    distanceM: Infinity,
    distanceAlongM: 0,
    remainingM: cum[cum.length - 1],
    index: 0,
  };

  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordToPoint(coordinates[i]);
    const b = coordToPoint(coordinates[i + 1]);
    const localB = toLocalMeters(a, b);
    const localP = toLocalMeters(a, point);
    const len2 = localB.x ** 2 + localB.y ** 2;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (localP.x * localB.x + localP.y * localB.y) / len2));
    const proj = {
      x: localB.x * t,
      y: localB.y * t,
    };
    const dx = localP.x - proj.x;
    const dy = localP.y - proj.y;
    const distanceM = Math.hypot(dx, dy);
    if (distanceM < best.distanceM) {
      const segLen = cum[i + 1] - cum[i];
      const distanceAlongM = cum[i] + segLen * t;
      best = {
        distanceM,
        distanceAlongM,
        remainingM: Math.max(0, cum[cum.length - 1] - distanceAlongM),
        index: i,
      };
    }
  }
  return best;
}

export function distanceToPolylineMeters(point, coordinates) {
  return projectToPolyline(point, coordinates).distanceM;
}

export const GPS_ACCURACY_IGNORE_M = 80;
export const OFF_ROUTE_THRESHOLD_M = 38;
export const REROUTE_COOLDOWN_MS = 9000;

export function isUsableGpsFix(accuracyM) {
  if (accuracyM == null || accuracyM === "") return true;
  const accuracy = Number(accuracyM);
  if (!Number.isFinite(accuracy)) return true;
  return accuracy <= GPS_ACCURACY_IGNORE_M;
}

export function createOffRouteTracker(options = {}) {
  return {
    thresholdM: options.thresholdM ?? OFF_ROUTE_THRESHOLD_M,
    neededHits: options.neededHits ?? 2,
    neededMs: options.neededMs ?? 3500,
    hits: 0,
    since: 0,
  };
}

export function createRerouteController(options = {}) {
  return {
    rerouting: false,
    lastRerouteAt: 0,
    cooldownMs: options.cooldownMs ?? REROUTE_COOLDOWN_MS,
  };
}

export function beginReroute(controller, now, { manual = false } = {}) {
  if (controller.rerouting) {
    return { controller, started: false, reason: "busy" };
  }
  if (
    !manual &&
    controller.lastRerouteAt &&
    now - controller.lastRerouteAt < controller.cooldownMs
  ) {
    return { controller, started: false, reason: "cooldown" };
  }
  return {
    controller: { ...controller, rerouting: true, lastRerouteAt: now },
    started: true,
    reason: "started",
  };
}

export function finishReroute(controller) {
  return { ...controller, rerouting: false };
}

export function updateOffRouteTracker(tracker, distanceM, now) {
  const next = { ...tracker };
  if (!(distanceM > next.thresholdM)) {
    next.hits = 0;
    next.since = 0;
    return { tracker: next, offRoute: false, shouldReroute: false };
  }
  next.hits += 1;
  if (!next.since) next.since = now;
  const longEnough = now - next.since >= next.neededMs;
  const enoughHits = next.hits >= next.neededHits;
  return {
    tracker: next,
    offRoute: true,
    shouldReroute: enoughHits || longEnough,
  };
}

export function maneuverProgress(maneuvers, coordinates, distanceAlongM) {
  const list = Array.isArray(maneuvers) ? maneuvers : [];
  if (!list.length || !coordinates?.length) {
    return {
      index: 0,
      nextIndex: 0,
      distanceToNextM: 0,
      remainingM: 0,
      arrived: true,
    };
  }
  const cum = cumulativeDistances(coordinates);
  const total = cum[cum.length - 1] || 0;
  const along = Math.max(0, Math.min(total, distanceAlongM));
  let index = 0;
  for (let i = 0; i < list.length; i++) {
    const endIdx = Math.min(coordinates.length - 1, list[i].end_shape_index ?? 0);
    const endM = cum[endIdx] ?? total;
    if (along <= endM + 8 || i === list.length - 1) {
      index = i;
      break;
    }
  }
  const current = list[index];
  const nextIndex = Math.min(list.length - 1, index + (index < list.length - 1 ? 1 : 0));
  const endIdx = Math.min(coordinates.length - 1, current.end_shape_index ?? coordinates.length - 1);
  const endM = cum[endIdx] ?? total;
  const distanceToNextM = Math.max(0, endM - along);
  const arrived = index >= list.length - 1 && (total - along) <= 25;
  return {
    index,
    nextIndex,
    distanceToNextM: index >= list.length - 1 ? Math.max(0, total - along) : distanceToNextM,
    remainingM: Math.max(0, total - along),
    arrived,
  };
}

export function maneuverArrow(type) {
  switch (type) {
    case 9:
    case 10:
    case 18:
    case 20:
    case 23:
      return "right";
    case 11:
      return "sharp-right";
    case 14:
    case 15:
    case 19:
    case 21:
    case 24:
      return "left";
    case 16:
      return "slight-left";
    case 12:
    case 13:
      return "uturn";
    case 4:
    case 5:
    case 6:
      return "arrive";
    case 26:
    case 27:
      return "roundabout";
    default:
      return "straight";
  }
}

export function shortTurnLabel(maneuver) {
  const text = maneuver?.instruction || "";
  if (/到着|目的地/.test(text)) return "到着";
  if (/右/.test(text) && /左/.test(text) === false) return "右折";
  if (/左/.test(text)) return "左折";
  if (/転回|Uターン/.test(text)) return "転回";
  return "直進";
}

export function formatCountdown(meters) {
  if (!Number.isFinite(meters)) return "--";
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km先`;
  return `${Math.max(0, Math.round(meters))}m先`;
}

export function formatEta(remainingSeconds, now = new Date()) {
  const sec = Math.max(0, Number(remainingSeconds) || 0);
  const eta = new Date(now.getTime() + sec * 1000);
  const hh = String(eta.getHours()).padStart(2, "0");
  const mm = String(eta.getMinutes()).padStart(2, "0");
  return `到着 ${hh}:${mm}`;
}

export function chooseHeading({ gpsHeading, gpsSpeed, compassHeading }) {
  const speed = Number(gpsSpeed);
  const gps = normalizeHeading(gpsHeading);
  const compass = normalizeHeading(compassHeading);
  if (Number.isFinite(speed) && speed >= 1.5 && gps != null) return gps;
  if (compass != null) return compass;
  return gps;
}

export function compassHeadingFromOrientation(event, screenAngle = 0) {
  if (!event) return null;
  if (Number.isFinite(event.webkitCompassHeading)) {
    return normalizeHeading(event.webkitCompassHeading + screenAngle);
  }
  if (!Number.isFinite(event.alpha)) return null;
  return normalizeHeading(360 - event.alpha + screenAngle);
}

export function shouldSpeakCue(distanceM, alreadySpoken, thresholdM) {
  return Number.isFinite(distanceM) && distanceM <= thresholdM && !alreadySpoken;
}
