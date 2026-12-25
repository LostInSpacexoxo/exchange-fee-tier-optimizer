import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Decimal } from "decimal.js";
import { locked, filled, summary, exposure, validId, } from "./journal.js";
import { plan, quote, round, settings } from "./model.js";
import { check, num } from "./types.js";
import { credentials, factories, validateTarget, } from "./venues/index.js";
function mode(o) {
    check((o.live ?? false) === (o.confirmLive ?? false) &&
        typeof (o.live ?? false) === "boolean", "Live operation requires both --live and --confirm-live");
    return o.live === true;
}
function connect(t, live) {
    validateTarget(t);
    const auth = live ? credentials(t) : {};
    const account = live
        ? createHash("sha256")
            .update(JSON.stringify([auth.apiKey, auth.account]))
            .digest("hex")
        : "simulation";
    return { account, v: factories[t.exchange](t.market, t.base, auth) };
}
function match(h, t, o, account) {
    check(h.exchange === t.exchange &&
        h.market === t.market &&
        h.base === t.base &&
        h.live === mode(o) &&
        h.account === account, "Journal target, account or mode mismatch");
    for (const [k, v] of Object.entries(o.settings ?? {}))
        check(h.settings[k] === v, "Journal settings mismatch");
}
async function fresh(v, h) {
    const b = await v.snapshot();
    check(b.symbol === h.symbol && b.contract === h.contract, "Instrument changed since arrival");
    return b;
}
function simFill(b, o, h) {
    const buy = h.settings.side === "buy";
    const available = (buy ? b.asks : b.bids)
        .filter(([p]) => (buy ? p <= o.price : p >= o.price))
        .reduce((n, [, q]) => n.plus(q), new Decimal(0));
    return Math.max(o.filled, round(Decimal.min(o.quantity, available), b.lot));
}
async function settle(j, v, h, o, cancelOnly = false) {
    const id = o.id;
    check(id, "Unacknowledged submission: reconcile with the exchange before continuing");
    async function observe() {
        const r = await v.inspect(h.symbol, id);
        j.append({
            type: "observed",
            id: id,
            terminal: r.terminal,
            filled: new Decimal(r.filled).times(h.contract).toNumber(),
        });
    }
    if (h.live)
        await observe();
    else if (!cancelOnly) {
        const qty = o.ioc ? o.quantity : simFill(await fresh(v, h), o, h);
        j.append({
            type: "observed",
            id,
            terminal: o.ioc || qty === o.quantity,
            filled: qty,
        });
    }
    if (o.terminal)
        return;
    j.append({ type: "cancel-request", id });
    if (h.live) {
        await v.cancel(h.symbol, id);
        await observe();
        check(o.terminal, "Cancellation pending: resume to reconcile");
    }
    else
        j.append({ type: "observed", id, terminal: true, filled: o.filled });
}
export async function drive(j, v, h) {
    const s = h.settings;
    while (!j.state.reason) {
        const last = j.state.orders.at(-1);
        if (last && !last.terminal) {
            await settle(j, v, h, last);
            continue;
        }
        const remaining = new Decimal(h.quantity).minus(filled(j.state));
        if (remaining.isZero() || last?.ioc) {
            j.append({
                type: "end",
                reason: remaining.isZero() ? "filled" : "IOC complete",
            });
            break;
        }
        const attempt = j.state.orders.length;
        let ioc = attempt > s.maxChases;
        if (ioc && !s.fallbackIoc) {
            j.append({ type: "end", reason: "chase budget exhausted" });
            break;
        }
        const b = await fresh(v, h);
        let quantity = round(remaining, b.lot), price;
        try {
            try {
                ({ price } = quote(b, s, h.arrivalMid, quantity, ioc));
            }
            catch (error) {
                if (ioc ||
                    !last ||
                    !s.fallbackIoc ||
                    !(error instanceof Error) ||
                    error.message !== "Chase bound exceeded")
                    throw error;
                ioc = true;
                ({ price } = quote(b, s, h.arrivalMid, quantity, true));
            }
            quantity = round(Decimal.min(quantity, new Decimal(s.maxNotionalUsd).minus(exposure(j.state)).div(price)), b.lot);
            ({ price } = quote(b, s, h.arrivalMid, quantity, ioc));
        }
        catch (e) {
            j.append({ type: "end", reason: e.message });
            break;
        }
        if (h.live) {
            const count = await v.openCount();
            check(Number.isSafeInteger(count) && num(count) < s.maxOpenOrders, "Open-order cap reached");
        }
        j.append({ type: "intent", attempt, ioc, quantity, price });
        const id = h.live
            ? await v.place(h.symbol, {
                side: s.side,
                price: new Decimal(price).toFixed(),
                size: new Decimal(quantity).div(h.contract).toFixed(),
                ioc,
            })
            : "sim-" + attempt;
        if (typeof id === "number")
            check(Number.isSafeInteger(id), "Imprecise order ID");
        check(typeof id === "number" || typeof id === "string", "Missing order ID");
        j.append({ type: "accepted", id: validId(String(id)) });
        if (!ioc)
            await delay(s.requoteMs);
    }
    return summary(j.state);
}
export async function execute(t, o) {
    const live = mode(o), { v, account } = connect(t, live);
    return locked(o.journal, o.resume === true, async (j) => {
        if (j.state.header)
            match(j.state.header, t, o, account);
        else {
            const s = settings(o.settings), b = await v.snapshot(), p = plan(b, s);
            j.append({
                type: "start",
                version: 1,
                exchange: t.exchange,
                market: t.market,
                base: t.base,
                live,
                account,
                symbol: b.symbol,
                arrivalMid: p.arrivalMid,
                quantity: p.quantity,
                contract: b.contract,
                settings: s,
            });
        }
        return drive(j, v, j.state.header);
    });
}
export async function cancel(o) {
    const live = mode(o);
    return locked(o.journal, true, async (j) => {
        const h = j.state.header;
        check(live === h.live, "Journal mode mismatch");
        const { v, account } = connect(h, live);
        match(h, h, o, account);
        if (j.state.reason)
            return summary(j.state);
        for (const order of j.state.orders.filter((x) => !x.terminal))
            await settle(j, v, h, order, true);
        j.append({ type: "end", reason: "cancelled by user" });
        return summary(j.state);
    });
}
