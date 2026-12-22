// Stands in for Termii during the SMS-mode suites: records every SMS instead of sending it.
// GET /messages lists them.
import http from "node:http";

export function startFakeTermii(port) {
  const sent = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/api/sms/send") {
        const msg = JSON.parse(body);
        sent.push({ ...msg, api_key: msg.api_key ? "(set)" : "(missing)", at: Date.now() });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ code: "ok", message_id: `fake-${sent.length}`, message: "Successfully Sent", balance: 99, user: "Test" }));
      } else if (req.url === "/messages") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(sent));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
