import { RestClientV5 } from "bybit-api";
import { book, check, instrument, state, type Factory } from "../types.js";
function result<T>(r: { retCode: number; result: T }) {
  check(r.retCode === 0, "Bybit rejected request");
  return r.result;
}
export const bybit: Factory = (
  market,
  base,
  { apiKey, apiSecret },
  baseUrl,
) => {
  const c = new RestClientV5({ key: apiKey, secret: apiSecret, baseUrl }),
    symbol = base + "USDT",
    category = market === "spot" ? "spot" : "linear";
  return {
    async snapshot() {
      const [meta, depth] = await Promise.all([
        c.getInstrumentsInfo({ category, symbol }),
        c.getOrderbook({ category, symbol, limit: 50 }),
      ]);
      const r = result(meta).list.find(
          (x) => x.symbol === symbol && x.status === "Trading",
        ),
        b = result(depth);
      check(
        r && (!("contractType" in r) || r.contractType === "LinearPerpetual"),
        "Inactive Bybit instrument",
      );
      const l = r.lotSizeFilter,
        step = "qtyStep" in l ? l.qtyStep : l.basePrecision;
      return book(
        instrument(
          symbol,
          r.priceFilter.tickSize,
          step,
          "qtyStep" in l ? l.minOrderQty : step,
          "minOrderAmt" in l ? l.minOrderAmt : l.minNotionalValue,
        ),
        b.b,
        b.a,
      );
    },
    async openCount() {
      const r = result(
        await c.getActiveOrders({
          category,
          ...(category === "linear" ? { settleCoin: "USDT" } : {}),
          limit: 50,
        }),
      );
      return r.nextPageCursor ? 50 : r.list.length;
    },
    async place(symbol, o) {
      return result(
        await c.submitOrder({
          category,
          symbol,
          side: o.side === "buy" ? "Buy" : "Sell",
          orderType: "Limit",
          qty: o.size,
          price: o.price,
          timeInForce: o.ioc ? "IOC" : "PostOnly",
        }),
      ).orderId;
    },
    async inspect(symbol, orderId) {
      let r = result(
        await c.getActiveOrders({ category, symbol, orderId }),
      ).list.find((x) => x.orderId === orderId);
      r ??= result(
        await c.getHistoricOrders({ category, symbol, orderId }),
      ).list.find((x) => x.orderId === orderId);
      check(r, "Unknown Bybit order");
      return state(
        r.orderStatus,
        r.cumExecQty,
        [
          "Filled",
          "Cancelled",
          "PartiallyFilledCanceled",
          "Rejected",
          "Deactivated",
        ],
        ["New", "PartiallyFilled", "Created", "PendingCancel"],
      );
    },
    cancel: async (symbol, orderId) =>
      result(await c.cancelOrder({ category, symbol, orderId })),
  };
};
