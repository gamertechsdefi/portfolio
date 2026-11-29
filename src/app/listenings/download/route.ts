import type { NextRequest } from "next/server";
import { getDownloadUrl, isDownloadableKey } from "@/lib/chants";

/**
 * GET /listenings/download?key=<object key>
 *
 * Redirects to a short-lived R2 URL that forces a "Save as" download.
 * The file is served by R2 directly; nothing is proxied through this server.
 */
export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key");
  if (!key || !isDownloadableKey(key)) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const url = await getDownloadUrl(key);
    if (!url) return new Response("Downloads unavailable", { status: 503 });
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[chants] failed to create download URL:", err);
    return new Response("Downloads unavailable", { status: 503 });
  }
}
