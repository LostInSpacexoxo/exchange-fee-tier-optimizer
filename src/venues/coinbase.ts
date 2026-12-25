import { CBAdvancedTradeClient } from "coinbase-api";
import { book, check, instrument, state, type Factory } from "../types.js";
export const coinbase: Factory = (
  market,
  base,
  { apiKey, apiSecret },
  baseUrl,
) => {
  const c = new CBAdvancedTradeClient({ apiKey, apiSecret, baseUrl });
  return {
    async snapshot() {
      const spot = market === "spot";
      const r = spot
        ? await c.getPublicProduct({ product_id: base + "-USD" })
        : (
            await c.getPublicProducts({
              product_type: "FUTURE",
              get_all_products: true,
            })
          ).products.find((p) => {
            const d =
              p.future_product_details as typeof p.future_product_details & {
                funding_rate?: string;
              };
            return (
              p.product_id.endsWith("-CDE") &&
              !p.trading_disabled &&
              !p.is_disabled &&
              !p.cancel_only &&
              (!p.status ||
                ["online", "active"].includes(p.status.toLowerCase())) &&
              (String(d?.funding_rate ?? "").trim() !== "" ||
                /\bperp\b/i.test(p.display_name)) &&
              [
                d?.contract_root_unit,
                p.base_display_symbol,
                p.base_currency_id,
                ({ ETP: "ETH", BIP: "BTC" } as Record<string, string>)[
                  p.product_id.split("-")[0]
                ],
              ].some((x) => x?.toUpperCase() === base)
            );
          });
      check(
        r && !r.trading_disabled && !r.is_disabled && !r.cancel_only,
        "No active Coinbase product",
      );
      const { pricebook: b } = await c.getPublicProductBook({
        product_id: r.product_id,
        limit: 100,
      });
      return book(
        instrument(
          r.product_id,
          r.price_increment || r.quote_increment,
          r.base_increment,
          r.base_min_size,
          r.quote_min_size || 0,
          spot ? 1 : (r.future_product_details?.contract_size ?? null),
        ),
        b.bids,
        b.asks,
      );
    },
    async openCount() {
      const r = await c.getOrders({
        order_status: ["OPEN", "PENDING", "QUEUED"],
        limit: 100,
      });
      return r.has_next ? 100 : r.orders.length;
    },
    async place(product_id, o) {
      const limit = { base_size: o.size, limit_price: o.price };
      const r = await c.submitOrder({
        product_id,
        side: o.side === "buy" ? "BUY" : "SELL",
        order_configuration: o.ioc
          ? { sor_limit_ioc: limit }
          : { limit_limit_gtc: { ...limit, post_only: true } },
      });
      check(r.success, "Coinbase order rejected");
      return r.success_response?.order_id;
    },
    async inspect(_, order_id) {
      const { order: r } = await c.getOrder({ order_id });
      return state(
        r.status,
        r.filled_size,
        ["FILLED", "CANCELLED", "EXPIRED", "FAILED"],
        ["OPEN", "PENDING", "QUEUED", "CANCEL_QUEUED"],
      );
    },
    async cancel(_, id) {
      const r = await c.cancelOrders({ order_ids: [id] });
      check(r.results[0]?.success, "Coinbase cancellation rejected");
    },
  };
};
