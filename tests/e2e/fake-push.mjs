// Test only: a fake push service (what Google or Apple run for real phones), on HTTPS like the
// real ones (web-push only sends over HTTPS), with a throwaway certificate made for this run. It records every
// message Bredda sends, still encrypted, and answers like a real one:
//   /push/<id>  201 Created
//   /gone/<id>  410 Gone (the phone uninstalled or blocked Bredda)
//   /fail/<id>  500 (a passing problem)
// GET /messages lists what came in; DELETE /messages forgets it.
import { createServer } from "node:https";

export function startFakePush(port, tls) {
  const messages = [];
  const server = createServer(tls, (req, res) => {
    if (req.method === "GET" && req.url === "/messages") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(messages));
    }
    if (req.method === "DELETE" && req.url === "/messages") {
      messages.length = 0;
      res.writeHead(204);
      return res.end();
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      messages.push({
        path: req.url,
        ttl: req.headers.ttl,
        urgency: req.headers.urgency,
        encoding: req.headers["content-encoding"],
        vapid: /^vapid t=[^,]+, k=/.test(req.headers.authorization ?? ""),
        body: Buffer.concat(chunks).toString("base64"),
        at: Date.now(),
      });
      const status = req.url.startsWith("/gone/") ? 410 : req.url.startsWith("/fail/") ? 500 : 201;
      res.writeHead(status);
      res.end();
    });
  });
  // Keep idle connections open: the push suite runs scripts with spawnSync, which freezes the test
  // for longer than Node's 5 s default, and its next request would reuse a socket closed meanwhile
  // (ECONNRESET).
  server.keepAliveTimeout = 10 * 60_000;
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
