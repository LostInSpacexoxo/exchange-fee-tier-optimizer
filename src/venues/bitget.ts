import { RestClientV2 } from "bitget-api";
import { Decimal } from "decimal.js";
import {
  book,
  check,
  instrument,
  state,
  unit,
  type Factory,
} from "../types.js";
export const bitget: Factory = (
  market,
  base,
  { apiKey, apiSecret, apiPass },
  baseUrl,
) => {
  const c = new RestClientV2({ apiKey, apiSecret, apiPass, baseUrl }),
    symbol = base + "USDT",
    productType = "USDT-FUTURES";
  if (market === "spot")
    return {
      async snapshot() {
        const [meta, { data: b }] = await Promise.all([
          c.getSpotSymbolInfo({ symbol }),
          c.getSpotOrderBookDepth({ symbol, type: "step0", limit: "100" }),
        ]);
        const r = meta.data.find(
          (x) => x.symbol === symbol && x.status === "online",
        );
        check(r, "Inactive Bitget spot pair");
        return book(
          instrument(
            symbol,
            unit(r.pricePrecision),
            unit(r.quantityPrecision),
            r.minTradeAmount,
            r.minTradeUSDT,
          ),
          b.bids,
          b.asks,
        );
      },
      async openCount() {
        return (await c.getSpotOpenOrders({ limit: "100" })).data.length;
      },
      async place(symbol, o) {
        return (
          await c.spotSubmitOrder({
            symbol,
            side: o.side,
            price: o.price,
            size: o.size,
            orderType: "limit",
            force: o.ioc ? "ioc" : "post_only",
          })
        ).data.orderId;
      },
      async inspect(_, orderId) {
        const r = (await c.getSpotOrder({ orderId })).data[0];
        return state(
          r.status,
          r.baseVolume,
          ["filled", "cancelled", "canceled"],
          ["live", "partially_filled", "new"],
        );
      },
      cancel: (symbol, orderId) => c.spotCancelOrder({ symbol, orderId }),
    };
  return {
    async snapshot() {
      const [meta, { data: b }] = await Promise.all([
        c.getFuturesContractConfig({ symbol, productType }),
        c.getFuturesMergeDepth({
          symbol,
          productType,
          precision: "scale0",
          limit: "50",
        }),
      ]);
      const r = meta.data.find(
        (x) =>
          x.symbol === symbol &&
          x.symbolStatus === "normal" &&
          x.symbolType === "perpetual",
      );
      check(r, "Inactive Bitget linear perp");
      return book(
        instrument(
          symbol,
          new Decimal(r.priceEndStep).times(unit(r.pricePlace)).toNumber(),
          r.sizeMultiplier,
          r.minTradeNum,
          r.minTradeUSDT,
        ),
        b.bids,
        b.asks,
      );
    },
    async openCount() {
      const { entrustedList } = (
        await c.getFuturesOpenOrders({ productType, limit: "100" })
      ).data;
      return entrustedList === null ? 0 : entrustedList.length;
    },
    async place(symbol, o) {
      return (
        await c.futuresSubmitOrder({
          symbol,
          productType,
          marginCoin: "USDT",
          marginMode: "crossed",
          side: o.side,
          price: o.price,
          size: o.size,
          orderType: "limit",
          force: o.ioc ? "ioc" : "post_only",
        })
      ).data.orderId;
    },
    async inspect(symbol, orderId) {
      const r = (await c.getFuturesOrder({ symbol, productType, orderId }))
        .data;
      return state(
        r.state,
        r.baseVolume,
        ["filled", "canceled", "cancelled"],
        ["live", "partially_filled", "new"],
      );
    },
    cancel: (symbol, orderId) =>
      c.futuresCancelOrder({ symbol, productType, orderId }),
  };
};
