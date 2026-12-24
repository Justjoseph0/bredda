// Stands in for Google's sign-in during the tests, so no real Google account is used. It checks what
// Google checks (the app's ID, secret and return address, PKCE) and its sign-in page is a small form:
// the test types which Google account to be (its ID, email, and whether Google verified the email).
// Test-only extras, never in the real service:
//   GET  /_auths                 every sign-in that reached the page
//   GET  /_tokens                every code exchange: { ok, error }
//   POST /_mode?token=&tamper=   token: ok or down (HTTP 500); tamper: nonce, aud, iss, expired or oldauth
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";

export const FAKE_GOOGLE = { clientId: "fake-client.apps.googleusercontent.com", secret: "fake-google-secret" };

const b64url = (v) => Buffer.from(v).toString("base64url");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function startFakeGoogle(port) {
  const origin = `http://127.0.0.1:${port}`;
  const auths = [];
  const tokens = [];
  const codes = new Map();
  const mode = { token: "ok", tamper: "" };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, origin);
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const redirect = (to) => {
      res.writeHead(302, { location: to });
      res.end();
    };
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const p = url.pathname;
      const form = Object.fromEntries(new URLSearchParams(raw));
      if (p === "/_auths") return json(200, auths);
      if (p === "/_tokens") return json(200, tokens);
      if (p === "/_mode") {
        for (const k of ["token", "tamper"]) if (url.searchParams.has(k)) mode[k] = url.searchParams.get(k);
        return json(200, mode);
      }

      if (p === "/o/oauth2/v2/auth") {
        const q = Object.fromEntries(url.searchParams);
        auths.push(q);
        if (q.client_id !== FAKE_GOOGLE.clientId) return json(401, { error: "invalid_client" });
        if (q.response_type !== "code" || !q.state || !q.nonce || q.code_challenge_method !== "S256" || !q.code_challenge) {
          return json(400, { error: "invalid_request" });
        }
        const hidden = Object.entries(q).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Fake Google</title>
<h1>Fake Google: choose an account</h1>
<form method="post" action="/choose">${hidden}
<label>Google ID <input name="sub" id="g-sub"></label>
<label>Email <input name="email" id="g-email"></label>
<label>Verified <select name="verified" id="g-verified"><option>true</option><option>false</option></select></label>
<button name="action" value="continue" id="g-continue">Continue</button>
<button name="action" value="cancel" id="g-cancel">Cancel</button>
</form>`);
      }

      if (p === "/choose" && req.method === "POST") {
        const back = new URL(form.redirect_uri);
        back.searchParams.set("state", form.state);
        if (form.action === "cancel") {
          back.searchParams.set("error", "access_denied");
          return redirect(back.toString());
        }
        const code = b64url(randomBytes(16));
        codes.set(code, { ...form, used: false });
        back.searchParams.set("code", code);
        return redirect(back.toString());
      }

      if (p === "/token" && req.method === "POST") {
        const fail = (status, error) => {
          tokens.push({ ok: false, error });
          return json(status, { error });
        };
        if (mode.token === "down") return fail(500, "server_error");
        if (form.client_id !== FAKE_GOOGLE.clientId || form.client_secret !== FAKE_GOOGLE.secret) return fail(401, "invalid_client");
        const c = codes.get(form.code);
        if (!c || c.used || form.grant_type !== "authorization_code" || form.redirect_uri !== c.redirect_uri) return fail(400, "invalid_grant");
        if (createHash("sha256").update(form.code_verifier ?? "").digest("base64url") !== c.code_challenge) return fail(400, "invalid_grant");
        c.used = true;
        const now = Math.floor(Date.now() / 1000);
        const claims = {
          iss: mode.tamper === "iss" ? "https://evil.example" : origin,
          aud: mode.tamper === "aud" ? "someone-else" : c.client_id,
          sub: c.sub,
          email: c.email,
          email_verified: c.verified === "true",
          nonce: mode.tamper === "nonce" ? "not-the-nonce" : c.nonce,
          iat: now,
          // When the person last typed their password. Google sends it when the app asked for
          // max_age (signing in again); "oldauth" pretends that was an hour ago.
          ...(c.max_age !== undefined ? { auth_time: mode.tamper === "oldauth" ? now - 3600 : now } : {}),
          exp: mode.tamper === "expired" ? now - 3600 : now + 3600,
        };
        tokens.push({ ok: true });
        return json(200, {
          access_token: b64url(randomBytes(16)),
          id_token: `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify(claims))}.fake-signature`,
          token_type: "Bearer",
          expires_in: 3600,
        });
      }
      json(404, { error: "not found" });
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
