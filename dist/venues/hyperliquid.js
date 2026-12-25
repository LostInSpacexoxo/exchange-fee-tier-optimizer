import { Decimal } from "decimal.js";
import { RestClient } from "@siebly/hyperliquid-api";
import { book, check, instrument, num, state, unit, } from "../types.js";
export const hyperliquid = (market, base, { privateKey, account }, baseUrl) => {
    const c = new RestClient({ privateKey, accountAddress: account, baseUrl });
    return {
        async snapshot() {
            let symbol = base, decimals;
            if (market === "spot") {
                const m = await c.getSpotMetadata(), names = [
                    base,
                    ...(["ETH", "BTC"].includes(base) ? ["U" + base] : []),
                ];
                const usd = m.tokens.find((t) => t.name === "USDC");
                const pair = m.universe.find((p) => p.tokens[1] === usd?.index &&
                    m.tokens.some((t) => t.index === p.tokens[0] && names.includes(t.name)));
                check(pair, "No Hyperliquid USDC pair");
                symbol = pair.name;
                decimals = m.tokens.find((t) => t.index === pair.tokens[0]).szDecimals;
            }
            else {
                const r = (await c.getPerpMetadata()).universe.find((x) => x.name === base && !x.isDelisted);
                check(r, "No active Hyperliquid perp");
                decimals = r.szDecimals;
            }
            const { levels: [b, a], } = await c.getOrderBook({ coin: symbol });
            const tick = Math.max(10 ** (decimals - (market === "spot" ? 8 : 6)), Math.min(1, 10 ** (Math.floor(Math.log10(num(a[0].px))) - 4)));
            return book(instrument(symbol, tick, unit(decimals), unit(decimals), 10), b, a);
        },
        async openCount() {
            return (await c.getOpenOrders()).length;
        },
        async place(symbol, o) {
            const r = await c.submitLimitOrder({
                symbol,
                side: o.side,
                size: o.size,
                price: o.price,
                postOnly: !o.ioc,
                timeInForce: o.ioc ? "IOC" : "GTC",
            });
            check(r.status === "ok", "Hyperliquid order rejected");
            const s = r.response.data.statuses[0];
            check(s && !("error" in s), "Hyperliquid order rejected");
            return "resting" in s ? s.resting.oid : s.filled.oid;
        },
        async inspect(_, id) {
            const r = await c.getOrderStatus({ oid: id });
            check(r.status === "order", "Unknown Hyperliquid order");
            const { order, status } = r.order;
            return state(status, status === "filled"
                ? order.origSz
                : new Decimal(num(order.origSz)).minus(num(order.sz)).toNumber(), [
                "filled",
                "canceled",
                "rejected",
                ...(/Canceled$|Rejected$/.test(status) ? [status] : []),
            ], ["open"]);
        },
        cancel: (symbol, id) => c.cancelOrders({ cancels: [{ a: symbol, o: Number(id) }] }),
    };
};
