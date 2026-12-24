import { handleRoutePost } from "../../../lib/route-handler.js";


export const dynamic = "force-dynamic";

export async function POST(request) {
  return handleRoutePost(request);
}
