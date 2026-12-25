import http from "node:http";
import { once } from "node:events";
import nock from "nock";
import assert from "node:assert/strict";

nock.disableNetConnect();
nock.enableNetConnect(/^127\.0\.0\.1(:\d+)?$/);
export async function server(t, route) {
  const calls = [],
    faults = [];
  const s = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body =
      raw.startsWith("{") || raw.startsWith("[")
        ? JSON.parse(raw)
        : Object.fromEntries(new URLSearchParams(raw));
    const call = {
      path: url.pathname,
      method: req.method,
      q: Object.fromEntries(url.searchParams),
      body,
      headers: req.headers,
    };
    calls.push(call);
    try {
      const data = route(call);
      assert.notEqual(
        data,
        undefined,
        "Unhandled " + call.method + " " + call.path,
      );
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    } catch (e) {
      faults.push(e);
      res.writeHead(400);
      res.end("{}");
    }
  });
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  t.after(async () => {
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
    if (faults.length) throw faults[0];
  });
  return { url: "http://127.0.0.1:" + s.address().port, calls };
}
