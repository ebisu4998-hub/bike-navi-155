import {
  MAX_QUERY_CHARS,
  buildGeocodeQueries,
  normalizeJapaneseAddress,
  parseGsiResults,
  parseNominatimResults,
} from "../public/lib/geocode.js";

export {
  MAX_QUERY_CHARS,
  buildGeocodeQueries,
  normalizeJapaneseAddress,
  parseGsiResults,
  parseNominatimResults,
};

export const GSI_SEARCH_URL = "https://msearch.gsi.go.jp/address-search/AddressSearch";
export const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
export const GEOCODE_USER_AGENT = "BikeNavi155/1.0 (kanto-delivery-nav)";

async function fetchJson(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", ...headers },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchGsi(query) {
  const url = `${GSI_SEARCH_URL}?q=${encodeURIComponent(query)}`;
  return parseGsiResults(await fetchJson(url));
}

export async function searchNominatim(query) {
  const url =
    `${NOMINATIM_SEARCH_URL}?format=json&countrycodes=jp&accept-language=ja&limit=5&q=` +
    encodeURIComponent(query);
  return parseNominatimResults(
    await fetchJson(url, { "User-Agent": GEOCODE_USER_AGENT }),
  );
}

export async function geocodeJapaneseQuery(rawQuery) {
  const normalized = normalizeJapaneseAddress(rawQuery);
  if (!normalized) {
    return { error: "住所を入力してください。", status: 400 };
  }
  if (normalized.length > MAX_QUERY_CHARS) {
    return { error: "住所が長すぎます。", status: 400 };
  }

  const queries = buildGeocodeQueries(normalized);
  for (const query of queries) {
    const gsi = await searchGsi(query);
    if (gsi.length) {
      return {
        query: rawQuery,
        normalized,
        matchedQuery: query,
        results: gsi.slice(0, 5),
      };
    }
  }

  const nominatim = await searchNominatim(normalized);
  if (nominatim.length) {
    return {
      query: rawQuery,
      normalized,
      matchedQuery: normalized,
      results: nominatim,
    };
  }

  return {
    error: "住所が見つかりませんでした。番地まで入れて再度お試しください。",
    status: 404,
  };
}
