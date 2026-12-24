import { handleGeocodeGet } from "../../../lib/geocode-handler.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return handleGeocodeGet(request);
}
