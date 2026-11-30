import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session-cookie";

export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  // Someone with a session cookie opening the welcome page goes straight to their animals.
  // (If the session turns out to be invalid, /animals sends them on to /login.)
  if (token && request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/animals", request.url));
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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
