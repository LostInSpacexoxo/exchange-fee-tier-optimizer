import { RestClient } from "okx-api";
import { book, check, instrument, state, type Factory } from "../types.js";
export const okx: Factory = (
  market,
  base,
  { apiKey, apiSecret, apiPass },
  baseUrl,
) => {
  const c = new RestClient({ apiKey, apiSecret, apiPass, baseUrl }),
    spot = market === "spot",
    instType = spot ? "SPOT" : "SWAP",
    instId = base + "-USDT" + (spot ? "" : "-SWAP");
  return {
    async snapshot() {
      const [meta, [b]] = await Promise.all([
        c.getInstruments({ instType, instId }),
        c.getOrderBook({ instId, sz: "100" }),
      ]);
      const r = meta.find((x) => x.instId === instId && x.state === "live");
      check(
        r && (spot || (r.ctType === "linear" && r.ctValCcy === base)),
        "Inactive OKX instrument",
      );
      return book(
        instrument(
          instId,
          r.tickSz,
          r.lotSz,
          r.minSz,
          0,
          spot ? 1 : (r.ctVal ?? null),
        ),
        b.bids,
        b.asks,
      );
    },
    async openCount() {
      return (await c.getOrderList({ instType, limit: "100" })).length;
    },
    async place(instId, o) {
      const [r] = await c.submitOrder({
        instId,
        side: o.side,
        tdMode: spot ? "cash" : "cross",
        ordType: o.ioc ? "ioc" : "post_only",
        sz: o.size,
        px: o.price,
      });
      check(r.sCode === "0", "OKX order rejected");
      return r.ordId;
    },
    async inspect(instId, ordId) {
      const [r] = await c.getOrderDetails({ instId, ordId });
      return state(
        r.state,
        r.accFillSz,
        ["canceled", "filled", "mmp_canceled"],
        ["live", "partially_filled"],
      );
    },
    cancel: (instId, ordId) => c.cancelOrder({ instId, ordId }),
  };
};
