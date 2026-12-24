import test from "node:test";
import assert from "node:assert/strict";
import { AUTH_EXPIRED_MESSAGE, apiErrorMessage, isAuthFailure } from "../lib/api-error.js";

test("maps HTTP 401 and sign_in_required to the Japanese reload message", () => {
  assert.equal(isAuthFailure(401, null, ""), true);
  assert.equal(isAuthFailure(403, { error: "sign_in_required" }, ""), true);
  assert.equal(
    apiErrorMessage(401, { error: "sign_in_required" }, "", "ルート検索に失敗しました。"),
    AUTH_EXPIRED_MESSAGE,
  );
  assert.equal(
    apiErrorMessage(500, { error: "ルート検索に失敗しました。" }, "", "fallback"),
    "ルート検索に失敗しました。",
  );
});
