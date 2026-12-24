import {
  MAX_BODY_BYTES,
  allowRequest,
  clientKey,
  japaneseValhallaError,
  parseRouteLocations,
  proxyMotorcycleRoute,
} from "./valhalla.js";

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function handleRoutePost(request) {
  if (!allowRequest(clientKey(request))) {
    return json(429, {
      error: "ルート検索が多すぎます。1分ほど待ってから再度お試しください。",
    });
  }

  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > MAX_BODY_BYTES) {
    return json(413, { error: "リクエストが大きすぎます。" });
  }

  let raw;
  try {
    raw = await request.text();
  } catch {
    return json(400, { error: "リクエストを読み取れませんでした。" });
  }
  if (raw.length > MAX_BODY_BYTES) {
    return json(413, { error: "リクエストが大きすぎます。" });
  }

  let body;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return json(400, { error: "JSONの解析に失敗しました。" });
  }

  const parsed = parseRouteLocations(body);
  if (parsed.error) {
    return json(400, { error: parsed.error });
  }

  try {
    const { upstream, payload } = await proxyMotorcycleRoute(
      parsed.locations,
      parsed.roadMode,
    );
    if (!upstream.ok || !payload || !payload.trip) {
      const status = upstream.ok ? 502 : upstream.status;
      return json(status >= 400 ? status : 502, {
        error: japaneseValhallaError(upstream.status, payload),
      });
    }
    return json(200, payload);
  } catch (err) {
    const aborted = err && (err.name === "AbortError" || err.code === "ABORT_ERR");
    return json(504, {
      error: aborted
        ? "ルートサーバーへの接続がタイムアウトしました。"
        : "ルートサーバーに接続できません。通信環境を確認してください。",
    });
  }
}
