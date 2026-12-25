import { SpotClient, DerivativesClient } from "@siebly/kraken-api";
import { book, check, instrument, state, unit, } from "../types.js";
export const kraken = (market, base, { apiKey, apiSecret }, baseUrl) => {
    const options = { apiKey, apiSecret, baseUrl }, asset = base === "BTC" ? "XBT" : base;
    if (market === "spot") {
        const c = new SpotClient(options), pair = asset + "USD";
        return {
            async snapshot() {
                const [pairs, depth] = await Promise.all([
                    c.getAssetPairs({ pair }),
                    c.getOrderBook({ pair, count: 100 }),
                ]);
                const r = Object.values(pairs.result).find((x) => x.altname === pair), b = Object.values(depth.result)[0];
                check(r && r.status === "online", "Inactive Kraken pair");
                return book(instrument(pair, r.tick_size ?? unit(r.pair_decimals), unit(r.lot_decimals), r.ordermin, r.costmin ?? 0), b.bids, b.asks);
            },
            async openCount() {
                return Object.keys((await c.getOpenOrders()).result.open).length;
            },
            async place(pair, o) {
                return (await c.submitOrder({
                    pair,
                    type: o.side,
                    ordertype: "limit",
                    volume: o.size,
                    price: o.price,
                    ...(o.ioc ? { timeinforce: "IOC" } : { oflags: "post" }),
                })).result.txid[0];
            },
            async inspect(_, txid) {
                const r = (await c.getOrders({ txid })).result[txid];
                return state(r.status, r.vol_exec, ["closed", "canceled", "expired"], ["open", "pending"]);
            },
            cancel: (_, txid) => c.cancelOrder({ txid }),
        };
    }
    const c = new DerivativesClient(options), symbol = "PF_" + asset + "USD";
    return {
        async snapshot() {
            const [meta, { orderBook: b }] = await Promise.all([
                c.getInstruments(),
                c.getOrderbook({ symbol }),
            ]);
            const r = meta.instruments.find((x) => x.symbol.toUpperCase() === symbol && x.tradeable);
            check(r, "No active Kraken linear perp");
            const step = unit(r.contractValueTradePrecision ?? 0);
            return book(instrument(symbol, r.tickSize, step, step, 0, r.contractSize ?? null), b.bids, b.asks);
        },
        async openCount() {
            return (await c.getOpenOrders()).openOrders.length;
        },
        async place(symbol, o) {
            const { sendStatus: r } = await c.submitOrder({
                symbol,
                side: o.side,
                limitPrice: Number(o.price),
                size: Number(o.size),
                orderType: o.ioc ? "ioc" : "post",
            });
            return r.order_id;
        },
        async inspect(_, id) {
            const r = (await c.getOrderStatus({ orderIds: [id] })).orders.find((x) => x.order.orderId === id);
            check(r, "Unknown Kraken futures order");
            return state(r.status, r.order.filled, ["FULLY_EXECUTED", "CANCELLED", "REJECTED"], ["ENTERED_BOOK"]);
        },
        cancel: (_, order_id) => c.cancelOrder({ order_id }),
    };
};
