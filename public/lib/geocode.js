export const MAX_QUERY_CHARS = 180;

export function normalizeJapaneseAddress(input) {
  let text = String(input ?? "").normalize("NFKC");
  text = text.replace(/〒/g, " ");
  text = text.replace(/[‐‑‒–—―−ー]/g, "-");
  text = text.replace(/\s+/g, " ").trim();
  text = text.replace(/^\d{3}-?\d{4}\s*/, "");
  return text.trim();
}

function pushUnique(list, value) {
  const text = String(value || "").trim();
  if (text && !list.includes(text)) list.push(text);
}

export function buildGeocodeQueries(normalized) {
  const queries = [];
  const base = normalizeJapaneseAddress(normalized);
  pushUnique(queries, base);

  const withoutRoom = base.replace(/\s*[0-9]{1,4}\s*(号室|室|F|階)?\s*$/u, "").trim();
  pushUnique(queries, withoutRoom);

  const hyphen = base.match(/^(.*?\d+(?:-\d+){1,3})/u);
  if (hyphen) pushUnique(queries, hyphen[1]);

  const chome = base.match(/^(.*?\d+丁目(?:\d+番)?(?:\d+号)?)/u);
  if (chome) pushUnique(queries, chome[1]);

  const parts = base.split(" ");
  while (parts.length > 1 && queries.length < 6) {
    parts.pop();
    pushUnique(queries, parts.join(" "));
  }
  return queries.slice(0, 6);
}

export function parseGsiResults(payload) {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((feature) => {
      const coords = feature?.geometry?.coordinates;
      const lon = Number(coords?.[0]);
      const lat = Number(coords?.[1]);
      const label = feature?.properties?.title || "";
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !label) return null;
      return { label, lat, lon, source: "gsi" };
    })
    .filter(Boolean);
}

export function parseNominatimResults(payload) {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((row) => {
      const lat = Number(row?.lat);
      const lon = Number(row?.lon);
      const label = row?.display_name || "";
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !label) return null;
      return { label, lat, lon, source: "nominatim" };
    })
    .filter(Boolean);
}
