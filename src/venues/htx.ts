import { SpotClient, FuturesClient } from "@siebly/htx-api";
import {
  book,
  check,
  instrument,
  state,
  unit,
  type Factory,
} from "../types.js";
export const htx: Factory = (
  market,
  base,
  { apiKey, apiSecret, account },
  baseUrl,
) => {
  const options = { apiKey, apiSecret, baseUrl };
  if (market === "spot") {
    const c = new SpotClient(options),
      symbol = base.toLowerCase() + "usdt";
    return {
      async snapshot() {
        const [meta, b] = await Promise.all([
          c.getMarketSymbolsSettings({ symbols: symbol }),
          c.getMarketDepth({ symbol, type: "step0" }),
        ]);
        const r = meta.data.find(
          (x) => x.symbol === symbol && x.state === "online",
        );
        check(r, "Inactive HTX pair");
        return book(
          instrument(
            symbol,
            unit(r.pp),
            unit(r.ap),
            r.lominoa ?? r.minoa ?? unit(r.ap),
            r.minov,
          ),
          b.tick.bids,
          b.tick.asks,
        );
      },
      async openCount() {
        return (await c.getOpenOrders({ "account-id": account, size: 100 }))
          .data.length;
      },
      async place(symbol, o) {
        check(account, "HTX spot account required");
        return (
          await c.submitOrder({
            symbol,
            "account-id": account,
            type: `${o.side}-${o.ioc ? "ioc" : "limit-maker"}`,
            price: o.price,
            amount: o.size,
          })
        ).data;
      },
      async inspect(_, orderId) {
        const r = (await c.getOrder({ orderId })).data;
        return state(
          r.state,
          r["field-amount"],
          ["filled", "canceled", "partial-canceled"],
          ["submitted", "partial-filled", "canceling", "created"],
        );
      },
      cancel: (symbol, orderId) => c.cancelOrderById({ symbol, orderId }),
    };
  }
  const c = new FuturesClient(options),
    contract_code = base + "-USDT";
  return {
    async snapshot() {
      const [meta, b] = await Promise.all([
        c.getLinearSwapContractInfo({ contract_code }),
        c.getLinearSwapMarketDepth({ contract_code, type: "step0" }),
      ]);
      const r = meta.data.find(
        (x) => x.contract_code === contract_code && x.contract_status === 1,
      );
      check(r, "Inactive HTX linear swap");
      return book(
        instrument(
          contract_code,
          r.price_tick,
          1,
          1,
          0,
          r.contract_size ?? null,
        ),
        b.tick.bids,
        b.tick.asks,
      );
    },
    async openCount() {
      return (await c.getLinearSwapCrossOpenOrders({ page_size: 50 })).data
        .total_size;
    },
    async place(contract_code, o) {
      return (
        await c.submitLinearSwapCrossOrder({
          contract_code,
          direction: o.side,
          volume: Number(o.size),
          price: o.price,
          lever_rate: 1,
          offset: "open",
          order_price_type: o.ioc ? "ioc" : "post_only",
        })
      ).data.order_id_str;
    },
    async inspect(contract_code, order_id) {
      const r = (
        await c.getLinearSwapCrossOrderInfo({ contract_code, order_id })
      ).data[0];
      return state(r.status, r.trade_volume, [5, 6, 7], [1, 2, 3, 4, 11]);
    },
    cancel: (contract_code, order_id) =>
      c.cancelLinearSwapCrossOrder({ contract_code, order_id }),
  };
};
