import test from "node:test";
import assert from "node:assert/strict";
import { factories } from "../dist/venues/index.js";
import { server } from "./server.mjs";

import { fixtures, future } from "./public-fixtures.mjs";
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
test("Coinbase display-name perpetual fallback skips dated, inactive and non-CDE products", async (t) => {
  const routes = fixtures("coinbase", false),
    key = "/api/v3/brokerage/market/products";
  routes[key].products[routes[key].products.length - 1] = {
    ...future,
    display_name: "ETH Perp",
    future_product_details: {
      ...future.future_product_details,
      funding_rate: "",
    },
  };
  const { url } = await server(t, (r) => routes[r.path]);
  const b = await factories.coinbase("perp", "ETH", {}, url).snapshot();
  assert.equal(b.symbol, "ETP-20DEC30-CDE");
});
test("Gate nonpositive minimum defaults to one contract for decimal contracts", async (t) => {
  const routes = fixtures("gateio", false);
  Object.assign(routes["/futures/usdt/contracts/ETH_USDT"], {
    order_size_min: "-1",
    enable_decimal: true,
  });
  const { url } = await server(t, (r) => routes[r.path]);
  const b = await factories.gateio("perp", "ETH", {}, url).snapshot();
  assert.equal(b.minSize, 0.1);
  assert.equal(b.lot, 0.1);
});
