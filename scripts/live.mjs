import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (process.env.FEE_OPT_LIVE_DATA !== "1") {
  console.error("Set FEE_OPT_LIVE_DATA=1 to contact public exchange APIs.");
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), "fee-public-"));
function cli(...args) {
  return JSON.parse(
    execFileSync(process.execPath, ["dist/cli.js", ...args], {
      encoding: "utf8",
      timeout: 120000,
      stdio: ["ignore", "pipe", "inherit"],
    }),
  );
}
try {
  for (const market of ["spot", "perp"]) {
    const r = cli(
      "compare-fees",
      "--symbol",
      "ETH",
      "--market",
      market,
      "--notional-usd",
      "10000",
      "--fallback-ioc",
    );
    assert.deepEqual(r.errors, []);
    assert.equal(new Set(r.ranked.map((x) => x.exchange)).size, 10);
    assert.equal(r.ranked.length, 30);
    console.log("Verified ten " + market + " comparisons.");
    const args = [
      "--exchange",
      "gateio",
      "--symbol",
      "ETH",
      "--market",
      market,
      "--notional-usd",
      "100",
      "--max-chases",
      "1",
      "--requote-ms",
      "100",
      "--fallback-ioc",
    ];
    assert.equal(cli("plan", ...args).dryRun, true);
    const execution = cli(
      "execute",
      ...args,
      "--journal",
      join(dir, market + ".jsonl"),
    );
    assert.equal(execution.header.live, false);
    assert.ok(execution.orders.length > 0 && execution.reason);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
