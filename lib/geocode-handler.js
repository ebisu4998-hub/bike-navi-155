import { allowRequest, clientKey } from "./valhalla.js";
import { geocodeJapaneseQuery } from "./geocode.js";

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function handleGeocodeGet(request) {
  if (!allowRequest(clientKey(request))) {
    return json(429, {
      error: "住所検索が多すぎます。1分ほど待ってから再度お試しください。",
    });
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("q") || "";
  const result = await geocodeJapaneseQuery(query);
  if (result.error) {
    return json(result.status || 502, { error: result.error });
  }
  return json(200, result);
}
