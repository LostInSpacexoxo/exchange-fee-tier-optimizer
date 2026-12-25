import { Decimal } from "decimal.js";
import { RestClient } from "gateio-api";
import {
  book,
  check,
  instrument,
  num,
  state,
  unit,
  type Factory,
} from "../types.js";
export const gateio: Factory = (
  market,
  base,
  { apiKey, apiSecret },
  baseUrl,
) => {
  const c = new RestClient({ apiKey, apiSecret, baseUrl }),
    symbol = base + "_USDT",
    settle = "usdt" as const;
  if (market === "spot")
    return {
      async snapshot() {
        const [r, b] = await Promise.all([
          c.getSpotCurrencyPair({ currency_pair: symbol }),
          c.getSpotOrderBook({ currency_pair: symbol, limit: 100 }),
        ]);
        check(
          r.id === symbol && r.trade_status === "tradable",
          "Inactive Gate spot pair",
        );
        return book(
          instrument(
            symbol,
            unit(r.precision),
            unit(r.amount_precision),
            r.min_base_amount,
            r.min_quote_amount,
          ),
          b.bids,
          b.asks,
        );
      },
      async openCount() {
        return (
          await c.getSpotOpenOrders({ limit: 100, account: "spot" })
        ).reduce((n, g) => n + num(g.total), 0);
      },
      async place(currency_pair, o) {
        return (
          await c.submitSpotOrder({
            currency_pair,
            side: o.side,
            price: o.price,
            amount: o.size,
            time_in_force: o.ioc ? "ioc" : "poc",
            account: "spot",
          })
        ).id;
      },
      async inspect(currency_pair, order_id) {
        const r = await c.getSpotOrder({ currency_pair, order_id });
        return state(
          r.status,
          r.filled_amount ??
            new Decimal(num(r.amount)).minus(num(r.left)).toNumber(),
          ["closed", "cancelled"],
          ["open"],
        );
      },
      cancel: (currency_pair, order_id) =>
        c.cancelSpotOrder({ currency_pair, order_id }),
    };
  return {
    async snapshot() {
      const [r, b] = await Promise.all([
        c.getFuturesContract({ settle, contract: symbol }),
        c.getFuturesOrderBook({ settle, contract: symbol, limit: 100 }),
      ]);
      check(
        r.name === symbol && r.type === "direct" && !r.in_delisting,
        "Inactive Gate linear contract",
      );
      const minimum = num(r.order_size_min, -Infinity);
      const min = minimum <= 0 ? 1 : minimum;
      return book(
        instrument(
          symbol,
          r.order_price_round,
          Math.min(1, min),
          min,
          0,
          r.quanto_multiplier ?? null,
        ),
        b.bids,
        b.asks,
      );
    },
    async openCount() {
      return (await c.getFuturesOrders({ settle, status: "open", limit: 100 }))
        .length;
    },
    async place(contract, o) {
      const r = await c.submitFuturesOrder({
        settle,
        contract,
        price: o.price,
        size: Number(o.size) * (o.side === "buy" ? 1 : -1),
        tif: o.ioc ? "ioc" : "poc",
      });
      return "id_string" in r && typeof r.id_string === "string"
        ? r.id_string
        : r.id;
    },
    async inspect(_, order_id) {
      const r = await c.getFuturesOrder({ settle, order_id });
      return state(
        r.status,
        new Decimal(r.size)
          .abs()
          .minus(new Decimal(num(r.left, -Infinity)).abs())
          .toNumber(),
        ["finished"],
        ["open"],
      );
    },
    cancel: (_, order_id) => c.cancelFuturesOrder({ settle, order_id }),
  };
};
