import { MainClient, USDMClient } from "binance";
import { book, check, instrument, state, type Factory } from "../types.js";
export const binance: Factory = (
  market,
  base,
  { apiKey, apiSecret },
  baseUrl,
) => {
  const options = { api_key: apiKey, api_secret: apiSecret, baseUrl },
    symbol = base + "USDT";
  const c =
    market === "spot" ? new MainClient(options) : new USDMClient(options);
  return {
    async snapshot() {
      const [meta, b] = await Promise.all([
        c instanceof MainClient
          ? c.getExchangeInfo({ symbol })
          : c.getExchangeInfo(),
        c.getOrderBook({ symbol, limit: 100 }),
      ]);
      const r = meta.symbols.find((x) => x.symbol === symbol);
      check(
        r &&
          r.status === "TRADING" &&
          (!("contractType" in r) || r.contractType === "PERPETUAL"),
        "Inactive Binance instrument",
      );
      const price = r.filters.find((f) => f.filterType === "PRICE_FILTER"),
        lot = r.filters.find((f) => f.filterType === "LOT_SIZE"),
        notional = r.filters.find(
          (f) => f.filterType === "NOTIONAL" || f.filterType === "MIN_NOTIONAL",
        );
      check(
        price && "tickSize" in price && lot && "stepSize" in lot,
        "Missing Binance filters",
      );
      return book(
        instrument(
          symbol,
          price.tickSize,
          lot.stepSize,
          lot.minQty,
          notional
            ? "minNotional" in notional
              ? notional.minNotional
              : "notional" in notional
                ? notional.notional
                : undefined
            : 0,
        ),
        b.bids,
        b.asks,
      );
    },
    async openCount() {
      return (
        await (c instanceof MainClient
          ? c.getOpenOrders()
          : c.getAllOpenOrders())
      ).length;
    },
    async place(symbol, o) {
      const p = {
        symbol,
        side: o.side === "buy" ? ("BUY" as const) : ("SELL" as const),
        price: Number(o.price),
        quantity: Number(o.size),
      };
      const r =
        c instanceof MainClient
          ? await c.submitNewOrder({
              ...p,
              ...(o.ioc
                ? { type: "LIMIT" as const, timeInForce: "IOC" as const }
                : { type: "LIMIT_MAKER" as const }),
            })
          : await c.submitNewOrder({
              ...p,
              type: "LIMIT",
              timeInForce: o.ioc ? "IOC" : "GTX",
            });
      return r.orderId;
    },
    async inspect(symbol, orderId) {
      const r = await c.getOrder({ symbol, orderId });
      return state(
        r.status,
        r.executedQty,
        ["FILLED", "EXPIRED", "CANCELED", "REJECTED", "EXPIRED_IN_MATCH"],
        ["NEW", "PARTIALLY_FILLED", "PENDING_CANCEL"],
      );
    },
    cancel: (symbol, orderId) => c.cancelOrder({ symbol, orderId }),
  };
};
