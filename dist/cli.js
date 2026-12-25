#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { compareFees, plan, settings, execute, cancel, status, publicSnapshot, exchanges, } from "./index.js";
import { check, InputError } from "./types.js";
import { disclosure, validateTarget } from "./venues/index.js";
const help = `exchange-fee-tier-optimizer 0.1.0

compare-fees  Compare estimated costs on live public books (all venues by default)
plan          Print a rounded plan for --exchange NAME
execute       Simulate or execute a plan with --journal PATH
status        Inspect --journal PATH
cancel        Cancel open orders owned by --journal PATH

Market: --exchange NAME or --exchanges CSV (compare), --symbol ETH, --market spot|perp
Order: --side buy|sell --notional-usd 100 --offset-bps 0
Model: --tier standard|vip1 --maker-bps N --taker-bps N --fee-tiers FILE --fill-probability 0.5
Bounds: --max-notional-usd 100 --max-open-orders 5 --max-chases 3 --max-chase-bps 25
        --requote-ms 1000 --max-slippage-bps 50 --max-spread-bps 50 --fallback-ioc
Execution: --journal PATH [--resume] [--dry-run | --live --confirm-live]
Venues: ${exchanges.join(", ")}

Plan always simulates. Execution defaults to dry-run.
${disclosure}`;
const nums = [
    "notional-usd",
    "max-notional-usd",
    "max-open-orders",
    "max-chases",
    "max-chase-bps",
    "max-slippage-bps",
    "max-spread-bps",
    "requote-ms",
    "offset-bps",
    "fill-probability",
];
const strings = [
    "exchange",
    "exchanges",
    "market",
    "symbol",
    "side",
    "journal",
    "fee-tiers",
    "tier",
    "maker-bps",
    "taker-bps",
    ...nums,
];
const flags = [
    "dry-run",
    "live",
    "confirm-live",
    "fallback-ioc",
    "resume",
    "help",
    "version",
];
const options = Object.fromEntries([
    ...strings.map((k) => [k, { type: "string" }]),
    ...flags.map((k) => [k, { type: "boolean" }]),
]);
const json = (v) => console.log(JSON.stringify(v, null, 2));
function finite(v) {
    check(typeof v === "string" && v.trim() && Number.isFinite(Number(v)), "Expected a finite number");
    return Number(v);
}
function message(e) {
    if (e instanceof InputError)
        return e.message;
    const code = e?.code;
    if (["EEXIST", "ENOENT", "EACCES", "ELOOP"].includes(code ?? ""))
        return "Journal or input file: " + code;
    return "Operation failed. Check venue availability, instrument, credentials and journal status.";
}
async function main() {
    let parsed;
    try {
        parsed = parseArgs({ options, allowPositionals: true, strict: true });
    }
    catch {
        throw new InputError("Invalid option. See --help.");
    }
    const { positionals } = parsed, cmd = positionals[0];
    const a = parsed.values;
    if (a.live)
        console.error(disclosure);
    if (a.help || (!cmd && !a.version)) {
        console.log(help);
        return;
    }
    if (a.version) {
        console.log("0.1.0");
        return;
    }
    check(positionals.length === 1 &&
        ["compare-fees", "plan", "execute", "status", "cancel"].includes(cmd), "Unknown command. See --help.");
    const live = a.live === true, confirmLive = a["confirm-live"] === true;
    check(live === confirmLive && !(live && a["dry-run"]), "Live operation requires both --live and --confirm-live");
    check(!live || cmd === "execute" || cmd === "cancel", "Live mode applies only to execute and cancel");
    const journal = String(a.journal ?? "");
    if (["execute", "status", "cancel"].includes(cmd))
        check(journal, "Supply --journal PATH");
    check(!a.resume || cmd === "execute", "Resume applies to execute");
    if (cmd === "status" || cmd === "cancel") {
        const allowed = cmd === "cancel"
            ? ["journal", "live", "confirm-live", "dry-run"]
            : ["journal"];
        check(Object.keys(a).every((k) => allowed.includes(k)), "This command takes its target from the journal");
    }
    if (cmd === "status") {
        json(status(journal));
        return;
    }
    if (cmd === "cancel") {
        const recorded = live ? undefined : status(journal);
        if (recorded?.header?.live) {
            json({
                dryRun: true,
                openOrders: recorded.orders.filter((x) => !x.terminal),
            });
            return;
        }
        json(await cancel({ journal, live, confirmLive }));
        return;
    }
    const saved = a.resume ? status(journal).header : undefined;
    const base = String(a.symbol ?? saved?.base ?? "ETH").toUpperCase(), market = String(a.market ?? saved?.market ?? "spot");
    const inputs = Object.fromEntries(nums
        .filter((k) => a[k] !== undefined)
        .map((k) => [
        k.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()),
        finite(a[k]),
    ]));
    if (a.side !== undefined) {
        check(a.side === "buy" || a.side === "sell", "Invalid side");
        inputs.side = a.side;
    }
    if (a["fallback-ioc"])
        inputs.fallbackIoc = true;
    const s = settings({ ...saved?.settings, ...inputs });
    if (cmd === "compare-fees") {
        check(!(a.exchange && a.exchanges), "Choose --exchange or --exchanges");
        const names = String(a.exchanges ?? a.exchange ?? exchanges.join(",")).split(",");
        const tier = a.tier ?? "standard";
        check(tier === "standard" || tier === "vip1", "Choose --tier standard or vip1");
        const tiers = a["fee-tiers"]
            ? JSON.parse(readFileSync(String(a["fee-tiers"]), "utf8"))
            : {};
        check(tiers && typeof tiers === "object" && !Array.isArray(tiers), "Invalid fee-tier file");
        for (const [venue, markets] of Object.entries(tiers)) {
            check(exchanges.includes(venue) &&
                markets &&
                typeof markets === "object", "Invalid fee-tier venue");
            for (const [kind, fees] of Object.entries(markets)) {
                check(["spot", "perp"].includes(kind) &&
                    fees &&
                    typeof fees === "object" &&
                    Object.keys(fees).length, "Invalid fee-tier market");
                for (const [role, bps] of Object.entries(fees))
                    check(["maker", "taker"].includes(role) && Number.isFinite(bps), "Invalid fee-tier rate");
            }
        }
        const maker = a["maker-bps"] === undefined ? undefined : finite(a["maker-bps"]), taker = a["taker-bps"] === undefined ? undefined : finite(a["taker-bps"]);
        const result = await compareFees({
            base,
            market,
            exchanges: names,
            settings: s,
            tier,
            overrides: tiers,
            fees: {
                ...(maker !== undefined ? { maker } : {}),
                ...(taker !== undefined ? { taker } : {}),
            },
        });
        json(result);
        if (result.errors.length)
            process.exitCode = 1;
        return;
    }
    check(!a.exchanges, "Use --exchange for a single venue");
    const target = {
        exchange: (a.exchange ?? saved?.exchange),
        market,
        base,
    };
    validateTarget(target);
    if (cmd === "plan") {
        const b = await publicSnapshot(target);
        json({
            ...target,
            tick: b.tick,
            lot: b.lot,
            contract: b.contract,
            minSize: b.minSize,
            minNotional: b.minNotional,
            ...plan(b, s),
        });
        return;
    }
    json(await execute(target, {
        journal,
        settings: inputs,
        live,
        confirmLive,
        resume: a.resume === true,
    }));
}
main().catch((e) => {
    console.error(message(e));
    process.exitCode = 1;
});
