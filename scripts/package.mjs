import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const tmp = mkdtempSync(join(tmpdir(), "fee-pack-"));
try {
  const env = { ...process.env, npm_config_cache: join(tmp, "cache") };
  const npm = (args, cwd) =>
    execFileSync("npm", args, {
      cwd,
      env,
      encoding: "utf8",
      maxBuffer: 10_000_000,
    });
  const [pack] = JSON.parse(
    npm(
      ["pack", "--json", "--ignore-scripts", "--pack-destination", tmp],
      process.cwd(),
    ),
  );
  const tarball = join(tmp, pack.filename);
  const modules = [
    "index",
    "cli",
    "comparison",
    "execution",
    "journal",
    "model",
    "types",
    ...[
      "index",
      "gateio",
      "kucoin",
      "coinbase",
      "hyperliquid",
      "kraken",
      "htx",
      "binance",
      "bybit",
      "okx",
      "bitget",
    ].map((x) => "venues/" + x),
  ];
  const allowed = [
    "README.md",
    "LICENSE",
    "package.json",
    ...modules.flatMap((m) =>
      ["js", "d.ts"].map((ext) => "dist/" + m + "." + ext),
    ),
  ].sort();
  const entries = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .trimEnd()
    .split("\n");
  assert.deepEqual(entries.sort(), allowed.map((x) => "package/" + x).sort());
  const forbidden = [
    /-----BEGIN (?:EC |RSA |OPENSSH )?PRIVATE KEY-----/,
    /\b(?:gh[pousr]_|github_pat_|npm_)[a-zA-Z0-9_]{20,}/,
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
    /\b(?:API_(?:KEY|SECRET|PASSPHRASE)|PRIVATE_KEY)\s*[:=]\s*["'][^"'$<>\s]{12,}["']/i,
    /\/(?:home\/box|workspace\/codex-runs|Users\/[^/\s]+)\//,
  ];
  for (const entry of entries) {
    const content = execFileSync("tar", ["-xOzf", tarball, entry], {
      encoding: "utf8",
    });
    assert.ok(
      !forbidden.some((re) => re.test(content)),
      "Unexpected credential or local path in " + entry,
    );
  }
  const consumer = join(tmp, "consumer");
  mkdirSync(consumer);
  npm(
    [
      "install",
      "--prefix",
      consumer,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      tarball,
    ],
    consumer,
  );
  const help = execFileSync(
    join(consumer, "node_modules", ".bin", "exchange-fee-tier-optimizer"),
    ["--help"],
    { cwd: consumer, encoding: "utf8" },
  );
  assert.match(help, /compare-fees/);
  assert.match(help, /0\.1% builder fee/);
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import {plan, exchanges} from 'exchange-fee-tier-optimizer'; if(typeof plan !== 'function' || exchanges.length !== 10) process.exit(1)",
    ],
    { cwd: consumer },
  );
  console.log(
    "Verified " +
      entries.length +
      " packed files, script-free installation, CLI executable and library import.",
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
