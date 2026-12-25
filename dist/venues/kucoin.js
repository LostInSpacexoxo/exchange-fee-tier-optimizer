import { randomUUID } from "node:crypto";
import { SpotClient, FuturesClient } from "kucoin-api";
import { book, check, instrument, state } from "../types.js";
export const kucoin = (market, base, { apiKey, apiSecret, apiPass }, baseUrl) => {
    const options = { apiKey, apiSecret, apiPassphrase: apiPass, baseUrl };
    if (market === "spot") {
        const c = new SpotClient(options), symbol = base + "-USDT";
        return {
            async snapshot() {
                const [{ data: r }, { data: b }] = await Promise.all([
                    c.getSymbol({ symbol }),
                    c.getOrderBookLevel100({ symbol }),
                ]);
                check(r.symbol === symbol && r.enableTrading, "Inactive KuCoin spot pair");
                return book(instrument(symbol, r.priceIncrement, r.baseIncrement, r.baseMinSize, r.minFunds), b.bids, b.asks);
            },
            async openCount() {
                let count = 0;
                for (const symbol of (await c.getHFActiveSymbols()).data.symbols) {
                    count += (await c.getHFActiveOrdersPaginated({ symbol, pageSize: 50 })).data.totalNum;
                    if (count >= 50)
                        break;
                }
                return count;
            },
            async place(symbol, o) {
                return (await c.submitHFOrder({
                    symbol,
                    side: o.side,
                    price: o.price,
                    size: o.size,
                    type: "limit",
                    clientOid: randomUUID(),
                    postOnly: !o.ioc,
                    timeInForce: o.ioc ? "IOC" : "GTC",
                })).data.orderId;
            },
            async inspect(symbol, orderId) {
                const r = (await c.getHFOrderDetailsByOrderId({ symbol, orderId }))
                    .data;
                return state(r.active, r.dealSize, [false], [true]);
            },
            cancel: (symbol, orderId) => c.cancelHFOrder({ symbol, orderId }),
        };
    }
    const c = new FuturesClient(options), symbol = (base === "BTC" ? "XBT" : base) + "USDTM";
    return {
        async snapshot() {
            const [{ data: r }, { data: b }] = await Promise.all([
                c.getSymbol({ symbol }),
                c.getPartOrderBookLevel2Depth100({ symbol }),
            ]);
            check(r.symbol === symbol && r.status === "Open" && !r.isInverse, "Inactive KuCoin linear contract");
            return book(instrument(symbol, r.tickSize, r.lotSize, r.lotSize, 0, r.multiplier ?? null), b.bids, b.asks);
        },
        async openCount() {
            return (await c.getOrders({ status: "active" })).data.totalNum;
        },
        async place(symbol, o) {
            return (await c.submitOrder({
                symbol,
                side: o.side,
                price: o.price,
                size: Number(o.size),
                type: "limit",
                leverage: 1,
                clientOid: randomUUID(),
                postOnly: !o.ioc,
                timeInForce: o.ioc ? "IOC" : "GTC",
            })).data.orderId;
        },
        async inspect(_, orderId) {
            const r = (await c.getOrderByOrderId({ orderId })).data;
            return state(r.isActive, r.dealSize, [false], [true]);
        },
        cancel: (_, orderId) => c.cancelOrderById({ orderId }),
    };
};
