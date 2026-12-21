import { DEFAULT_REFRESH_TOKEN_COOKIE, updateSession } from "@insforge/sdk/ssr/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, portalSessionCookie } from "./lib/auth-cookies";

export async function proxy(request: NextRequest) {
  const baseUrl = process.env.INSFORGE_URL;
  const anonKey = process.env.INSFORGE_ANON_KEY;
  if (!baseUrl || !anonKey || !request.cookies.has(portalSessionCookie) || !request.cookies.has(DEFAULT_REFRESH_TOKEN_COOKIE)) {
    return NextResponse.next();
  }

  const outgoing = new NextResponse();
  const result = await updateSession({
    baseUrl, anonKey, options: authCookieOptions, refreshLeewaySeconds: 0,
    requestCookies: request.cookies,
    responseCookies: outgoing.cookies,
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }),
  });
  if (result.error && (result.error.statusCode >= 500 || result.error.statusCode === 429)) {
    return new NextResponse("No se pudo renovar la sesión. Vuelve a intentar en unos segundos.", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
  // An overlapping request might already have rotated the refresh cookie.
  if (!result.refreshed) return NextResponse.next();

  const response = NextResponse.next({ request: { headers: new Headers(request.headers) } });
  for (const cookie of outgoing.cookies.getAll()) response.cookies.set(cookie);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/", "/api/logistica/evidencia", "/api/logistica/destinos", "/api/logistica/calcas/foto"],
};
