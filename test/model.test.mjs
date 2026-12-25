import test from "node:test";
import assert from "node:assert/strict";
import { plan, compare, settings, quote } from "../dist/index.js";
const snapshot = {
  symbol: "ETH",
  tick: 0.05,
  lot: 0.01,
  minSize: 0.01,
  contract: 1,
  minNotional: 1,
  bids: [[99.95, 2]],
  asks: [
    [100.05, 0.2],
    [100.1, 2],
  ],
};
test("passive tick, lot and full-depth IOC limit", () => {
  const s = settings({ notionalUsd: 100, offsetBps: 1 });
  const p = plan(snapshot, s);
  assert.equal(p.price, 99.9);
  assert.equal(p.quantity, 1);
  assert.equal(quote(snapshot, s, p.arrivalMid, 1, true).price, 100.1);
});
test("refuse excess chase, slippage, spread and insufficient depth", () => {
  const s = settings({});
  for (const [book, options, mid, qty, ioc] of [
    [snapshot, s, 90, 1, false],
    [snapshot, settings({ maxSlippageBps: 6 }), 100, 1, true],
    [snapshot, settings({ maxSpreadBps: 1 }), 100, 1, false],
    [snapshot, s, 100, 10, true],
  ])
    assert.throws(() => quote(book, options, mid, qty, ioc));
});
test("model decomposes maker and multi-level taker cost", () => {
  const rows = compare(
    "binance",
    "spot",
    snapshot,
    settings({ notionalUsd: 100 }),
    { maker: 2, taker: 5 },
  );
  const maker = rows.find((x) => x.strategy === "maker"),
    taker = rows.find((x) => x.strategy === "taker");
  assert.ok(Math.abs(maker.costUsd - (-0.05 + 99.95 * 0.0002)) < 1e-10);
  assert.ok(Math.abs(taker.costUsd - (0.09 + 100.09 * 0.0005)) < 1e-10);
});
