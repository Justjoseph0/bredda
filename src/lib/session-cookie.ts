// Shared by the session code and proxy.ts, so keep this file free of server-only imports.
export const SESSION_COOKIE = "bredda_session";
// Browsers cap cookie lifetime at about 400 days. One year, renewed on every visit,
// means a farmer who uses the app at least once a year never has to log in again.
export const SESSION_DAYS = 365;
export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
