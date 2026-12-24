export const DEFAULT_VALHALLA_BASE_URL = "https://valhalla1.openstreetmap.de";
export const VALHALLA_CLIENT_ID = "bike-navi-155";
export const ROUTE_TIMEOUT_MS = 20000;
export const MAX_BODY_BYTES = 4096;

export const ROAD_MODES = {
  local: {
    use_highways: 0.0,
    use_tolls: 0.0,
    use_trails: 0.0,
  },
  express: {
    use_highways: 0.8,
    use_tolls: 1.0,
    use_trails: 0.0,
  },
};

export const MOTORCYCLE_COSTING = {
  costing: "motorcycle",
  costing_options: {
    motorcycle: { ...ROAD_MODES.local },
  },
  units: "kilometers",
  language: "ja-JP",
};

export function getServerValhallaBaseUrl() {
  const raw = (process.env.VALHALLA_BASE_URL || DEFAULT_VALHALLA_BASE_URL).trim();
  return raw.replace(/\/+$/, "");
}

export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseLatLon(point) {
  if (!point || typeof point !== "object") return null;
  const lat = Number(point.lat);
  const lon = Number(point.lon);
  if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function parseRoadMode(value) {
  if (value == null || value === "" || value === "local") return "local";
  if (value === "express") return "express";
  return null;
}

export function parseRouteLocations(body) {
  if (!body || typeof body !== "object") {
    return { error: "リクエスト形式が正しくありません。" };
  }
  const locations = body.locations;
  if (!Array.isArray(locations) || locations.length !== 2) {
    return { error: "出発地と目的地の2点が必要です。" };
  }
  const start = parseLatLon(locations[0]);
  const end = parseLatLon(locations[1]);
  if (!start || !end) {
    return { error: "座標が不正です。緯度・経度を確認してください。" };
  }
  const roadMode = parseRoadMode(body.roadMode);
  if (!roadMode) {
    return { error: "高速・有料道路の指定が不正です。" };
  }
  return { locations: [start, end], roadMode };
}

export function buildMotorcycleRouteRequest(locations, roadMode = "local") {
  const mode = parseRoadMode(roadMode) || "local";
  return {
    locations: locations.map(({ lat, lon }) => ({ lat, lon })),
    costing: "motorcycle",
    costing_options: {
      motorcycle: { ...ROAD_MODES[mode] },
    },
    units: "kilometers",
    language: "ja-JP",
  };
}

export function japaneseValhallaError(status, payload) {
  const code = payload && (payload.error_code || payload.status_code);
  const raw = payload && (payload.error || payload.message);
  if (status === 400 || code === 442 || code === 171) {
    return "ルートが見つかりません。出発地と目的地を道路の近くに指定してください。";
  }
  if (status === 429) {
    return "ルート検索が混み合っています。少し待ってから再度お試しください。";
  }
  if (status >= 500) {
    return "ルートサーバーでエラーが発生しました。しばらくしてから再度お試しください。";
  }
  if (typeof raw === "string" && raw.trim()) {
    return `ルート検索に失敗しました（${raw}）。`;
  }
  return "ルート検索に失敗しました。";
}

const hits = new Map();
const WINDOW_MS = 60_000;
const MAX_HITS = 30;

export function clientKey(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip") || "local";
}

export function allowRequest(key) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export async function proxyMotorcycleRoute(locations, roadMode = "local") {
  const base = getServerValhallaBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ROUTE_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${base}/route`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Client-Id": VALHALLA_CLIENT_ID,
      },
      body: JSON.stringify(buildMotorcycleRouteRequest(locations, roadMode)),
      signal: controller.signal,
    });
    const text = await upstream.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    return { upstream, payload, text };
  } finally {
    clearTimeout(timer);
  }
}
