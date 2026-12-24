export const AUTH_EXPIRED_MESSAGE = "認証が切れました。ページを再読み込みしてください";

export function isAuthFailure(status, payload, rawText = "") {
  if (status === 401) return true;
  const blob = [
    payload && payload.error,
    payload && payload.message,
    payload && payload.code,
    rawText,
  ]
    .filter(Boolean)
    .join(" ");
  return /sign_in_required/i.test(blob);
}

export function apiErrorMessage(status, payload, rawText, fallback) {
  if (isAuthFailure(status, payload, rawText)) return AUTH_EXPIRED_MESSAGE;
  if (payload && typeof payload.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}
