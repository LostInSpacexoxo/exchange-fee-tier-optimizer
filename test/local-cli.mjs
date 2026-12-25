// Test preload for subprocesses. Only a loopback port is configurable.
import assert from "node:assert/strict";
import nock from "nock";
import { factories } from "../dist/venues/index.js";
nock.disableNetConnect();
nock.enableNetConnect(/^127\.0\.0\.1(:\d+)?$/);
const port = Number(process.env.FEE_FIXTURE_PORT);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
for (const [name, create] of Object.entries(factories)) {
  factories[name] = (market, base, auth) => {
    assert.deepEqual(auth, {});
    return create(
      market,
      base,
      {},
      "http://127.0.0.1:" + port + "/" + name + "/" + market,
    );
  };
}
