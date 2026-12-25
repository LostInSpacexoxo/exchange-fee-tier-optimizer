import test from "node:test";
import assert from "node:assert/strict";
import { factories } from "../dist/venues/index.js";
import { server } from "./server.mjs";

const depth = { bids: [["100", "2"]], asks: [["101", "3"]] };
const coinbaseBook = {
  pricebook: {
    bids: [{ price: "100", size: "2" }],
    asks: [{ price: "101", size: "3" }],
  },
};
const product = {
  base_increment: "0.01",
  quote_min_size: "1",
  base_min_size: "0.01",
  price_increment: "0.01",
};
const future = {
  ...product,
  product_id: "ETP-20DEC30-CDE",
  status: "online",
  display_name: "Ether contract",
  future_product_details: {
    contract_size: "0.1",
    contract_root_unit: "ETH",
    funding_rate: "0",
    perpetual_details: {},
  },
};
import { spotMeta, perpMeta } from "./hyper-fixtures.mjs";
const binanceMeta = {
  symbols: [
    {
      symbol: "ETHUSDT",
      status: "TRADING",
      filters: [
        { filterType: "PRICE_FILTER", tickSize: "0.01" },
        { filterType: "LOT_SIZE", minQty: "0.01", stepSize: "0.01" },
        { filterType: "MIN_NOTIONAL", minNotional: "1" },
      ],
    },
  ],
};
function fixtures(exchange, spot) {
  const wrapped = (data) => ({ code: "200000", data }),
    bitget = (data) => ({ code: "00000", data }),
    ok = (data) => ({ code: "0", msg: "", data }),
    htx = (data) => ({ status: "ok", data });
  switch (exchange) {
    case "gateio":
      return spot
        ? {
            "/spot/currency_pairs/ETH_USDT": {
              id: "ETH_USDT",
              trade_status: "tradable",
              precision: 2,
              amount_precision: 2,
              min_base_amount: ".01",
              min_quote_amount: "1",
            },
            "/spot/order_book": depth,
          }
        : {
            "/futures/usdt/contracts/ETH_USDT": {
              name: "ETH_USDT",
              type: "direct",
              order_price_round: "0.01",
              order_size_min: 0,
              quanto_multiplier: ".1",
            },
            "/futures/usdt/order_book": {
              bids: [{ p: "100", s: 2 }],
              asks: [{ p: "101", s: 3 }],
            },
          };
    case "kucoin":
      return spot
        ? {
            "/api/v2/symbols/ETH-USDT": wrapped({
              symbol: "ETH-USDT",
              enableTrading: true,
              priceIncrement: ".01",
              baseIncrement: ".01",
              baseMinSize: ".01",
              minFunds: "1",
            }),
            "/api/v1/market/orderbook/level2_100": wrapped(depth),
          }
        : {
            "/api/v1/contracts/ETHUSDTM": wrapped({
              symbol: "ETHUSDTM",
              status: "Open",
              tickSize: 0.01,
              lotSize: 1,
              multiplier: 0.1,
            }),
            "/api/v1/level2/depth100": wrapped(depth),
          };
    case "coinbase":
      return {
        "/api/v3/brokerage/market/products/ETH-USD": {
          ...product,
          product_id: "ETH-USD",
        },
        "/api/v3/brokerage/market/products": {
          products: [
            {
              ...future,
              product_id: "DATED-CDE",
              future_product_details: {
                ...future.future_product_details,
                funding_rate: "",
              },
            },
            { ...future, product_id: "INACTIVE-CDE", trading_disabled: true },
            { ...future, product_id: "OTHER-VENUE" },
            future,
          ],
        },
        "/api/v3/brokerage/market/product_book": coinbaseBook,
      };
    case "kraken":
      return spot
        ? {
            "/0/public/AssetPairs": {
              error: [],
              result: {
                XETHZUSD: {
                  altname: "ETHUSD",
                  status: "online",
                  ordermin: ".01",
                  costmin: "1",
                  tick_size: ".01",
                  lot_decimals: 2,
                },
              },
            },
            "/0/public/Depth": { error: [], result: { XETHZUSD: depth } },
          }
        : {
            "/derivatives/api/v3/instruments": {
              result: "success",
              instruments: [
                {
                  symbol: "PF_ETHUSD",
                  tradeable: true,
                  tickSize: 0.01,
                  contractSize: 0.1,
                  contractValueTradePrecision: 0,
                },
              ],
            },
            "/derivatives/api/v3/orderbook": {
              result: "success",
              orderBook: depth,
            },
          };
    case "htx":
      return spot
        ? {
            "/v1/settings/common/market-symbols": htx([
              { symbol: "ethusdt", state: "online", pp: 2, ap: 2, minov: 1 },
            ]),
            "/market/depth": { status: "ok", tick: depth },
          }
        : {
            "/linear-swap-api/v1/swap_contract_info": htx([
              {
                contract_code: "ETH-USDT",
                contract_status: 1,
                price_tick: 0.01,
                contract_size: 0.1,
              },
            ]),
            "/linear-swap-ex/market/depth": { status: "ok", tick: depth },
          };
    case "hyperliquid":
      return {
        meta: perpMeta,
        spotMeta,
        perpDexs: [null],
        allPerpMetas: [perpMeta],
        l2Book: {
          coin: spot ? "@3" : "ETH",
          levels: [[{ px: "100", sz: "2" }], [{ px: "101", sz: "3" }]],
        },
      };
    case "binance": {
      const root = spot ? "/api/v3/" : "/fapi/v1/";
      return { [root + "exchangeInfo"]: binanceMeta, [root + "depth"]: depth };
    }
    case "okx":
      return {
        "/api/v5/public/instruments": ok([
          {
            instId: spot ? "ETH-USDT" : "ETH-USDT-SWAP",
            state: "live",
            tickSz: ".01",
            lotSz: spot ? ".01" : "1",
            minSz: spot ? ".01" : "1",
            ctType: "linear",
            ctVal: ".1",
            ctValCcy: "ETH",
          },
        ]),
        "/api/v5/market/books": ok([depth]),
      };
    case "bybit":
      return {
        "/v5/market/instruments-info": {
          retCode: 0,
          result: {
            list: [
              {
                symbol: "ETHUSDT",
                status: "Trading",
                priceFilter: { tickSize: ".01" },
                lotSizeFilter: spot
                  ? { basePrecision: ".01", minOrderAmt: "1" }
                  : {
                      qtyStep: ".01",
                      minOrderQty: ".01",
                      minNotionalValue: "1",
                    },
              },
            ],
          },
        },
        "/v5/market/orderbook": {
          retCode: 0,
          result: { b: depth.bids, a: depth.asks },
        },
      };
    case "bitget":
      return spot
        ? {
            "/api/v2/spot/public/symbols": bitget([
              {
                symbol: "ETHUSDT",
                status: "online",
                pricePrecision: "2",
                quantityPrecision: "2",
                minTradeAmount: ".01",
                minTradeUSDT: "1",
              },
            ]),
            "/api/v2/spot/market/orderbook": bitget(depth),
          }
        : {
            "/api/v2/mix/market/contracts": bitget([
              {
                symbol: "ETHUSDT",
                symbolStatus: "normal",
                symbolType: "perpetual",
                pricePlace: "3",
                priceEndStep: "10",
                sizeMultiplier: ".01",
                minTradeNum: ".01",
                minTradeUSDT: "1",
              },
            ]),
            "/api/v2/mix/market/merge-depth": bitget(depth),
          };
  }
}
for (const [exchange, create] of Object.entries(factories))
  for (const market of ["spot", "perp"]) {
    test(exchange + " " + market + " public normalization", async (t) => {
      const spot = market === "spot",
        routes = fixtures(exchange, spot);
      const { url, calls } = await server(
        t,
        (r) => routes[r.path === "/info" ? r.body.type : r.path],
      );
      const b = await create(market, "ETH", {}, url).snapshot();
      const contract =
        !spot &&
        ["gateio", "kucoin", "coinbase", "kraken", "htx", "okx"].includes(
          exchange,
        )
          ? 0.1
          : 1;
      assert.equal(b.contract, contract);
      assert.equal(b.tick, 0.01);
      assert.deepEqual(b.bids, [[100, contract === 1 ? 2 : 0.2]]);
      assert.deepEqual(b.asks, [[101, contract === 1 ? 3 : 0.3]]);
      assert.equal(
        b.lot,
        contract === 0.1 ? (exchange === "coinbase" ? 0.001 : 0.1) : 0.01,
      );
      if (exchange === "gateio" && !spot) assert.equal(b.minSize, 0.1);
      if (exchange === "coinbase" && !spot) {
        assert.equal(b.symbol, future.product_id);
        assert.equal(calls[0].q.product_type, "FUTURE");
        assert.equal(calls[0].q.get_all_products, "true");
      }
      for (const r of calls)
        assert.ok(
          !r.headers.authorization &&
            !r.headers["access-key"] &&
            !r.q.signature,
        );
    });
  }
