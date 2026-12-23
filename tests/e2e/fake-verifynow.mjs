// Stands in for VerifyNow (Message Central) during the SMS-mode suites: makes and checks codes
// like the real one, so no credit is spent. Test-only extras, never in the real service:
//   GET  /_sent                  every code request, with its code, so the tests can type it
//   GET  /_checks                every check request (the code typed, the answer given)
//   POST /_mode?send=&check=     ok, down (HTTP 500) or nocredit (800); default ok
//   POST /_mode?delay=ms         answers a send only after this many ms, like the real service over the internet
//   POST /_expire?id=            makes that code expired, as VerifyNow does after 60 seconds
//   POST /_revoke                refuses the tokens given so far (HTTP 401), as when one runs out
import http from "node:http";
import { randomInt } from "node:crypto";

export const FAKE_VERIFYNOW = { customerId: "C-FAKE-TEST", key: "fake-verifynow-password" };

export function startFakeVerifyNow(port) {
  const sent = [];
  const checks = [];
  const tokens = new Set();
  let tokenCount = 0;
  const mode = { send: "ok", check: "ok", delay: 0 };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const q = Object.fromEntries(url.searchParams);
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    req.resume();
    req.on("end", () => {
      const p = url.pathname;
      if (p === "/_sent") return json(200, sent);
      if (p === "/_checks") return json(200, checks);
      if (p === "/_mode") {
        if (q.send) mode.send = q.send;
        if (q.check) mode.check = q.check;
        if (q.delay !== undefined) mode.delay = Number(q.delay) || 0;
        return json(200, mode);
      }
      if (p === "/_expire") {
        const s = sent.find((x) => x.verificationId === q.id);
        if (s) s.expired = true;
        return json(200, { ok: Boolean(s) });
      }
      if (p === "/_revoke") {
        tokens.clear();
        return json(200, { ok: true });
      }

      if (p === "/auth/v1/authentication/token") {
        const key = Buffer.from(q.key ?? "", "base64").toString();
        if (q.customerId !== FAKE_VERIFYNOW.customerId || key !== FAKE_VERIFYNOW.key || q.scope !== "NEW") {
          return json(401, { responseCode: 401, message: "UNAUTHORIZED" });
        }
        const token = `fake-token-${++tokenCount}`;
        tokens.add(token);
        return json(200, { responseCode: 200, token });
      }
      if (!tokens.has(req.headers.authtoken)) return json(401, { responseCode: 401, message: "UNAUTHORIZED" });

      if (p === "/verification/v3/send" && req.method === "POST" && mode.delay > 0 && !req.delayed) {
        req.delayed = true;
        return setTimeout(() => req.emit("end"), mode.delay);
      }
      if (p === "/verification/v3/send" && req.method === "POST") {
        if (mode.send === "down") return json(500, { responseCode: 500, message: "SERVER_ERROR" });
        if (mode.send === "nocredit") return json(400, { responseCode: 800, message: "MAXIMUM_LIMIT_REACHED" });
        const verificationId = String(1000 + sent.length);
        const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
        sent.push({ ...q, verificationId, code, phone: `+${q.countryCode}${q.mobileNumber}`, at: Date.now(), expired: false, used: false });
        return json(200, {
          responseCode: 200,
          message: "SUCCESS",
          data: { verificationId, mobileNumber: q.mobileNumber, responseCode: "200", errorMessage: null, timeout: "60.0", smsCLI: null, transactionId: null },
        });
      }
      if (p === "/verification/v3/validateOtp" && req.method === "GET") {
        const s = sent.find((x) => x.verificationId === q.verificationId);
        const answer = (status, body) => {
          checks.push({ verificationId: q.verificationId, code: q.code, responseCode: body.responseCode });
          return json(status, body);
        };
        if (mode.check === "down") return answer(500, { responseCode: 500, message: "SERVER_ERROR" });
        if (!s) return answer(400, { responseCode: 505, message: "INVALID_VERIFICATION_ID" });
        if (s.used) return answer(400, { responseCode: 703, message: "ALREADY_VERIFIED" });
        if (s.expired || Date.now() - s.at > 60_000) return answer(400, { responseCode: 705, message: "VERIFICATION_EXPIRED" });
        if (q.code !== s.code) return answer(400, { responseCode: 702, message: "WRONG_OTP_PROVIDED" });
        s.used = true;
        return answer(200, { responseCode: 200, message: "SUCCESS", data: { verificationId: s.verificationId, verificationStatus: "VERIFICATION_COMPLETED", responseCode: "200", errorMessage: null } });
      }
      json(404, { responseCode: 404 });
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
