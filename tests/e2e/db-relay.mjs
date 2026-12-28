// A TCP relay between the test app and Postgres, so a suite can make the network fail the way a
// laptop's does. Control it over HTTP from a suite (see dbNetwork() in lib.mjs):
//   POST /cut      drop every open connection (the app sees them close)
//   POST /freeze   open connections go silent but stay open (a Wi-Fi change: nothing tells the app)
//   POST /down     refuse new connections and drop the open ones
//   POST /normal   accept new connections again (frozen ones stay frozen until the app drops them)
import { createConnection, createServer } from "node:net";
import { createServer as createHttp } from "node:http";

export async function startDbRelay(listenPort, controlPort, target) {
  const pairs = new Set();
  let down = false;
  const relay = createServer((client) => {
    if (down) return client.destroy();
    const server = createConnection(target);
    const pair = { client, server };
    pairs.add(pair);
    client.pipe(server);
    server.pipe(client);
    const end = () => {
      pairs.delete(pair);
      client.destroy();
      server.destroy();
    };
    client.on("error", end).on("close", end);
    server.on("error", end).on("close", end);
  });
  const cut = () => {
    for (const { client, server } of pairs) {
      client.destroy();
      server.destroy();
    }
    pairs.clear();
  };
  const control = createHttp((req, res) => {
    const what = req.url?.slice(1);
    if (what === "cut") cut();
    else if (what === "freeze") {
      for (const { client, server } of pairs) {
        client.unpipe(server);
        server.unpipe(client);
        client.pause();
        server.pause();
      }
    } else if (what === "down") {
      down = true;
      cut();
    } else if (what === "normal") down = false;
    else {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, open: pairs.size }));
  });
  await new Promise((r) => relay.listen(listenPort, "127.0.0.1", r));
  await new Promise((r) => control.listen(controlPort, "127.0.0.1", r));
  return {
    close: async () => {
      cut();
      await new Promise((r) => relay.close(r));
      await new Promise((r) => control.close(r));
    },
  };
}
