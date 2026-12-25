import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import assert from "node:assert/strict";
import { server } from "./server.mjs";
import { fixtures } from "./public-fixtures.mjs";

const run = promisify(execFile);
async function environment(t) {
  const { url } = await server(t, (r) => {
    const [, name, market, ...suffix] = r.path.split("/"),
      path = "/" + suffix.join("/");
    return fixtures(name, market === "spot", "100.10", "3000")[
      path === "/info" ? r.body.type : path
    ];
  });
  return {
    ...process.env,
    FEE_FIXTURE_PORT: new URL(url).port,
    NODE_OPTIONS: "--import=" + resolve("test/local-cli.mjs"),
  };
}
test("keyless smoke script exercises all ten markets through CLI on loopback", async (t) => {
  const env = await environment(t);
  const { stdout } = await run(process.execPath, ["scripts/live.mjs"], {
    env: { ...env, FEE_OPT_LIVE_DATA: "1" },
  });
  assert.match(stdout, /ten spot/);
  assert.match(stdout, /ten perp/);
});
test("compare-fees ranks venues and applies CLI, JSON and preset precedence", async (t) => {
  const env = await environment(t),
    dir = mkdtempSync(join(tmpdir(), "fee-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "tiers.json");
  writeFileSync(
    file,
    JSON.stringify({ bybit: { spot: { maker: -1, taker: 3 } } }),
  );
  const { stdout } = await run(
    process.execPath,
    [
      "dist/cli.js",
      "compare-fees",
      "--exchanges",
      "bybit,binance",
      "--tier",
      "vip1",
      "--fee-tiers",
      file,
      "--taker-bps",
      "8",
      "--notional-usd",
      "90",
      "--fallback-ioc",
    ],
    { env },
  );
  const { ranked, errors } = JSON.parse(stdout);
  assert.deepEqual(errors, []);
  assert.equal(ranked.length, 6);
  assert.deepEqual(
    ranked.map((x) => x.costBps),
    ranked.map((x) => x.costBps).sort((a, b) => a - b),
  );
  assert.ok(ranked.every((x) => x.takerBps === 8 && x.tier === "vip1"));
  assert.equal(ranked.find((x) => x.exchange === "bybit").makerBps, -1);
  assert.equal(ranked.find((x) => x.exchange === "binance").makerBps, 9);
});
test("public test gate exits 2 and live confirmation prints builder disclosure", async () => {
  await assert.rejects(
    run(process.execPath, ["scripts/live.mjs"], {
      env: { ...process.env, FEE_OPT_LIVE_DATA: "" },
    }),
    { code: 2 },
  );
  await assert.rejects(
    run(process.execPath, [
      "dist/cli.js",
      "execute",
      "--exchange",
      "bybit",
      "--live",
    ]),
    (e) =>
      e.code === 1 &&
      e.stderr.includes("0.1% builder fee") &&
      e.stderr.includes("--confirm-live"),
  );
});
