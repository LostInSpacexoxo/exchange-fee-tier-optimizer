import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  appendFileSync,
  chmodSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execute, cancel, status, settings, plan } from "../dist/index.js";
import { factories } from "../dist/venues/index.js";
import { locked } from "../dist/journal.js";

const target = { exchange: "gateio", market: "spot", base: "ETH" };
const snap = {
  symbol: "ETH_USDT",
  tick: 0.01,
  lot: 0.001,
  minSize: 0.001,
  minNotional: 1,
  contract: 1,
  bids: [[99.99, 10]],
  asks: [[100.01, 10]],
};
function setup(t, overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fee-execution-")),
    journal = join(dir, "journal.jsonl");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = {
    journal,
    settings: {
      notionalUsd: 90,
      requoteMs: 0,
      maxChases: 1,
      fallbackIoc: true,
    },
  };
  const events = () =>
    readFileSync(journal, "utf8").trimEnd().split("\n").map(JSON.parse);
  const venue = {
    snapshot: async () => snap,
    openCount: async () => 0,
    place: async () => {
      throw Error("Unexpected placement");
    },
    inspect: async () => {
      throw Error("Unexpected inspection");
    },
    cancel: async () => {
      throw Error("Unexpected cancel");
    },
    ...overrides,
  };
  t.mock.method(factories, "gateio", () => venue);
  return { journal, options, events, venue };
}
function live(t) {
  const names = ["GATEIO_API_KEY", "GATEIO_API_SECRET"];
  for (const n of names) {
    const prev = process.env[n];
    process.env[n] = randomUUID();
    t.after(() => {
      if (prev === undefined) delete process.env[n];
      else process.env[n] = prev;
    });
  }
  return { live: true, confirmLive: true };
}
test("dry-run journals attempts, cancels and IOC without private calls", async (t) => {
  const { options, events, journal } = setup(t);
  const s = await execute(target, options);
  assert.deepEqual(
    s.orders.map((o) => [o.ioc, o.filled]),
    [
      [false, 0],
      [false, 0],
      [true, 0.9],
    ],
  );
  assert.equal(s.reason, "filled");
  assert.equal(statSync(journal).mode & 0o777, 0o600);
  assert.deepEqual(
    events()
      .filter((e) => e.type === "cancel-request")
      .map((e) => e.id),
    ["sim-0", "sim-1"],
  );
  assert.equal(
    (await execute(target, { journal, resume: true })).reason,
    "filled",
  );
  await assert.rejects(execute(target, options), { code: "EEXIST" });
  await assert.rejects(
    execute(target, { journal, resume: true, settings: { maxChases: 2 } }),
    /mismatch/,
  );
});
test("partial fill during cancellation is subtracted before replacement", async (t) => {
  const flags = live(t),
    { options, venue, events } = setup(t);
  const sizes = [],
    cancelled = [];
  let id = 0,
    terminal = false;
  venue.place = async (_, o) => {
    assert.equal(events().at(-1).type, "intent");
    sizes.push(o.size);
    terminal = false;
    return String(++id);
  };
  venue.cancel = async (_, order) => {
    cancelled.push(order);
    terminal = true;
  };
  venue.inspect = async () =>
    id === 1
      ? { filled: terminal ? 0.5 : 0.2, terminal }
      : { filled: 0.4, terminal: true };
  const s = await execute(target, { ...options, ...flags });
  assert.deepEqual(sizes, ["0.9", "0.4"]);
  assert.deepEqual(cancelled, ["1"]);
  assert.equal(s.reason, "filled");
  assert.deepEqual(
    events()
      .filter((e) => e.type === "observed")
      .map((e) => e.filled),
    [0.2, 0.5, 0.4],
  );
});
test("lost submission acknowledgement blocks resume and cancel", async (t) => {
  const flags = live(t),
    { options, journal, venue } = setup(t);
  let submissions = 0;
  venue.place = async () => {
    submissions++;
    throw Error("connection lost");
  };
  await assert.rejects(
    execute(target, { ...options, ...flags }),
    /connection lost/,
  );
  assert.equal(status(journal).orders[0].id, undefined);
  await assert.rejects(
    execute(target, { journal, resume: true, ...flags }),
    /Unacknowledged/,
  );
  await assert.rejects(cancel({ journal, ...flags }), /Unacknowledged/);
  assert.equal(submissions, 1);
});
test("resume reconciles known order and cancel touches only its journal ID", async (t) => {
  const { options, venue, journal } = setup(t),
    flags = live(t);
  venue.place = async () => "owned-31";
  venue.inspect = async () => {
    throw Error("disconnected");
  };
  await assert.rejects(
    execute(target, { ...options, ...flags }),
    /disconnected/,
  );
  const ids = [];
  let confirmed = false;
  venue.inspect = async (_, id) => {
    ids.push(id);
    return { filled: 0.1, terminal: confirmed };
  };
  venue.cancel = async (_, id) => {
    ids.push(id);
    confirmed = true;
  };
  await assert.rejects(cancel({ journal }), /mode mismatch/);
  assert.equal(
    (await cancel({ journal, ...flags })).reason,
    "cancelled by user",
  );
  assert.deepEqual(ids, ["owned-31", "owned-31", "owned-31"]);
});
test("pending cancel blocks placement until terminal inspection on resume", async (t) => {
  const flags = live(t),
    { options, venue, journal } = setup(t);
  let placed = 0,
    checks = 0;
  venue.place = async () => String(++placed);
  venue.inspect = async () => {
    checks++;
    return checks <= 2
      ? { filled: 0, terminal: false }
      : { filled: 0.9, terminal: true };
  };
  venue.cancel = async () => {};
  await assert.rejects(execute(target, { ...options, ...flags }), /pending/);
  assert.equal(placed, 1);
  assert.equal(
    (await execute(target, { journal, resume: true, ...flags })).reason,
    "filled",
  );
  assert.equal(placed, 1);
});
test("open-order ceiling, both live flags, and authenticated account binding", async (t) => {
  const { options, journal, venue } = setup(t),
    flags = live(t);
  await assert.rejects(execute(target, { ...options, live: true }), /both/);
  await assert.rejects(
    execute(target, { ...options, confirmLive: true }),
    /both/,
  );
  venue.openCount = async () => 5;
  await assert.rejects(
    execute(target, { ...options, ...flags }),
    /Open-order cap/,
  );
  assert.equal(status(journal).orders.length, 0);
  process.env.GATEIO_API_KEY = randomUUID();
  await assert.rejects(
    execute(target, { journal, resume: true, ...flags }),
    /account or mode/,
  );
});
test("caps reject oversized and invalid inputs", () => {
  for (const bad of [
    { maxChases: 11 },
    { maxChases: -1 },
    { maxChases: 0.1 },
    { maxOpenOrders: 51 },
    { maxOpenOrders: 0 },
    { notionalUsd: Infinity },
    { maxNotionalUsd: 10001 },
    { offsetBps: NaN },
  ])
    assert.throws(() => settings(bad));
  assert.throws(() => plan(snap, { notionalUsd: 100.01 }), /Notional cap/);
});
test("lock exclusion, interrupted records and private permissions", async (t) => {
  const { journal, options } = setup(t);
  await execute(target, options);
  await locked(journal, true, async () => {
    assert.equal(statSync(journal + ".lock").mode & 0o777, 0o600);
    await assert.rejects(
      locked(journal, true, async () => {}),
      { code: "EEXIST" },
    );
  });
  chmodSync(journal, 0o644);
  assert.throws(() => status(journal), /private/);
  chmodSync(journal, 0o600);
  appendFileSync(journal, "{");
  assert.throws(() => status(journal), /Incomplete/);
});
test("unowned cancel records and regressing cumulative fills are rejected", async (t) => {
  const { journal, events, options } = setup(t);
  await execute(target, options);
  const prefix = events().slice(0, 3);
  for (const tail of [
    [{ type: "cancel-request", id: "unowned" }],
    [
      { type: "observed", id: "sim-0", filled: 0.2, terminal: false },
      { type: "observed", id: "sim-0", filled: 0.1, terminal: false },
    ],
  ]) {
    writeFileSync(
      journal,
      [...prefix, ...tail].map((e) => JSON.stringify(e)).join("\n") + "\n",
    );
    assert.throws(() => status(journal));
  }
});
test("chase distance can trigger an earlier price-limited IOC", async (t) => {
  const { options, venue } = setup(t);
  let calls = 0;
  venue.snapshot = async () =>
    ++calls < 3 ? snap : { ...snap, bids: [[100.29, 5]], asks: [[100.31, 5]] };
  const s = await execute(target, options);
  assert.deepEqual(
    s.orders.map((o) => o.ioc),
    [false, true],
  );
  assert.equal(s.orders[1].price, 100.31);
});
test("initial snapshot failure permits retry on the same path", async (t) => {
  const { options, venue, journal } = setup(t);
  venue.snapshot = async () => {
    throw Error("offline");
  };
  await assert.rejects(execute(target, options), /offline/);
  venue.snapshot = async () => snap;
  await execute(target, options);
  assert.equal(status(journal).filledQuantity, 0.9);
  assert.equal(status(journal).remainingQuantity, 0);
});
test("live mode requires venue credentials before creating an order", async (t) => {
  const { options, venue } = setup(t);
  const saved = process.env.GATEIO_API_KEY;
  delete process.env.GATEIO_API_KEY;
  t.after(() => {
    if (saved !== undefined) process.env.GATEIO_API_KEY = saved;
  });
  venue.snapshot = () =>
    assert.fail("Private preflight must precede network use");
  await assert.rejects(
    execute(target, { ...options, live: true, confirmLive: true }),
    /Missing GATEIO_API_KEY/,
  );
});
