import { NextResponse, type NextRequest } from "next/server";
import { adminMayOpen } from "@/lib/admin/gate";
import { ADMIN_COOKIE } from "@/lib/admin/rules";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session-cookie";

export async function proxy(request: NextRequest) {
  // /admin: only signed-in staff who may open that page. Everyone else gets the ordinary
  // "not found" page, with a real 404, before anything is rendered.
  const path = request.nextUrl.pathname;
  if (path === "/admin" || path.startsWith("/admin/")) {
    if (!(await adminMayOpen(request.cookies.get(ADMIN_COOKIE)?.value, path))) {
      return NextResponse.rewrite(new URL("/_admin-not-found", request.url), { status: 404 });
    }
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;

  // Someone with a session cookie opening the welcome page goes straight to Today.
  // (If the session turns out to be invalid, /today sends them on to /login.)
  if (token && request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/today", request.url));
  }

  // Renew the cookie's one-year lifetime on every page visit,
  // so farmers who keep using the app stay logged in.
  const response = NextResponse.next();
  if (token && request.method === "GET") {
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  }
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
