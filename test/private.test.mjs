import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { Wallet } from "ethers";
import { factories } from "../dist/venues/index.js";
import { server } from "./server.mjs";
import { spotMeta, perpMeta } from "./hyper-fixtures.mjs";

function credentials(exchange) {
  const auth = {
    apiKey: randomUUID(),
    apiSecret: randomBytes(32).toString("base64"),
    apiPass: randomUUID(),
    account: "42",
  };
  if (exchange === "coinbase")
    auth.apiSecret = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    }).privateKey.export({ format: "pem", type: "sec1" });
  if (exchange === "hyperliquid") {
    const wallet = Wallet.createRandom();
    auth.privateKey = wallet.privateKey;
    auth.account = wallet.address;
  }
  return auth;
}
const id = "7182";
function reply(exchange, spot, operation) {
  const data = operation === "place",
    inspect = operation === "inspect",
    count = operation === "count";
  switch (exchange) {
    case "gateio":
      return count
        ? []
        : data
          ? { id }
          : spot
            ? { status: "closed", filled_amount: "1" }
            : { status: "finished", size: 2, left: 1 };
    case "kucoin":
      return {
        code: "200000",
        data: count
          ? spot
            ? { symbols: [] }
            : { totalNum: 0 }
          : data
            ? { orderId: id }
            : spot
              ? { active: false, dealSize: "1" }
              : { isActive: false, dealSize: 1 },
      };
    case "coinbase":
      return count
        ? { orders: [], has_next: false }
        : data
          ? { success: true, success_response: { order_id: id } }
          : inspect
            ? { order: { status: "FILLED", filled_size: "1" } }
            : { results: [{ success: true, order_id: id }] };
    case "kraken":
      return spot
        ? {
            error: [],
            result: count
              ? { open: {} }
              : data
                ? { txid: [id] }
                : inspect
                  ? { [id]: { status: "closed", vol_exec: "1" } }
                  : { count: 1 },
          }
        : {
            result: "success",
            ...(count
              ? { openOrders: [] }
              : data
                ? { sendStatus: { status: "placed", order_id: id } }
                : inspect
                  ? {
                      orders: [
                        {
                          status: "CANCELLED",
                          order: { orderId: id, filled: 1 },
                        },
                      ],
                    }
                  : { cancelStatus: { status: "cancelled" } }),
          };
    case "htx":
      return {
        status: "ok",
        data: count
          ? spot
            ? []
            : { total_size: 0 }
          : data
            ? spot
              ? id
              : { order_id_str: id }
            : inspect
              ? spot
                ? { state: "filled", "field-amount": "1" }
                : [{ status: 6, trade_volume: 1 }]
              : id,
      };
    case "binance":
      return count
        ? []
        : { orderId: Number(id), status: "FILLED", executedQty: "1" };
    case "bybit":
      return {
        retCode: 0,
        result: count
          ? { list: [] }
          : inspect
            ? {
                list: [{ orderId: id, orderStatus: "Filled", cumExecQty: "1" }],
              }
            : { orderId: id },
      };
    case "okx":
      return {
        code: "0",
        msg: "",
        data: count
          ? []
          : [{ ordId: id, sCode: "0", state: "filled", accFillSz: "1" }],
      };
    case "bitget":
      return {
        code: "00000",
        data: count
          ? spot
            ? []
            : { entrustedList: null }
          : inspect
            ? spot
              ? [{ status: "filled", baseVolume: "1" }]
              : { state: "filled", baseVolume: "1" }
            : { orderId: id },
      };
  }
}
function verifyRequest(exchange, spot, phase, r, ioc) {
  const { headers: h, body: b, q, path } = r,
    p = { ...q, ...b },
    place = phase === "place",
    cancel = phase === "cancel";
  const tif = ioc ? "ioc" : "post";
  switch (exchange) {
    case "gateio":
      assert.equal(h["x-gate-channel-id"], "gateapinode");
      assert.ok(h.sign);
      if (place)
        assert.equal(spot ? p.time_in_force : p.tif, ioc ? "ioc" : "poc");
      break;
    case "kucoin":
      assert.equal(h["kc-api-partner"], spot ? "NODESDK" : "NODESDKFUTURES");
      assert.ok(h["kc-api-sign"] && h["kc-api-partner-sign"]);
      if (place) assert.equal(b.postOnly, !ioc);
      break;
    case "coinbase":
      assert.match(h["user-agent"], /cbnode/);
      assert.ok(h.authorization?.startsWith("Bearer "));
      if (place) {
        assert.match(b.client_order_id, /^cbnode/);
        assert.ok(
          ioc
            ? b.order_configuration.sor_limit_ioc
            : b.order_configuration.limit_limit_gtc.post_only,
        );
      }
      break;
    case "kraken":
      assert.ok(spot ? h["api-sign"] : h.authent);
      if (r.method === "POST") assert.equal(p.broker, "AA56 N84G TOOP ELJQ");
      if (place)
        assert.equal(
          spot ? (ioc ? p.timeinforce : p.oflags) : p.orderType,
          spot && ioc ? "IOC" : tif,
        );
      break;
    case "htx":
      assert.ok(q.Signature);
      if (r.method === "POST" && Object.keys(b).length)
        assert.equal(b.channel_code, "AA8568bd0c");
      if (place)
        assert.equal(
          spot ? p.type : p.order_price_type,
          spot
            ? ioc
              ? "buy-ioc"
              : "buy-limit-maker"
            : ioc
              ? "ioc"
              : "post_only",
        );
      break;
    case "binance":
      assert.ok(p.signature && h["x-mbx-apikey"]);
      if (place) {
        assert.match(p.newClientOrderId, spot ? /^x-C5MUFJUJ/ : /^x-AmC1cKnh/);
        assert.equal(
          spot && !ioc ? p.type : p.timeInForce,
          spot && !ioc ? "LIMIT_MAKER" : ioc ? "IOC" : "GTX",
        );
      }
      break;
    case "bybit":
      assert.equal(h["x-referer"], "bybitapinode");
      assert.ok(h["x-bapi-sign"]);
      if (place) assert.equal(b.timeInForce, ioc ? "IOC" : "PostOnly");
      break;
    case "okx":
      assert.ok(h["ok-access-sign"]);
      if (place) {
        assert.equal(b.tag, "159881cb7207BCDE");
        assert.equal(b.ordType, ioc ? "ioc" : "post_only");
      }
      break;
    case "bitget":
      assert.equal(h["x-channel-api-code"], "hbnni");
      assert.ok(h["access-sign"]);
      if (place) assert.equal(b.force, ioc ? "ioc" : "post_only");
      break;
  }
  if (cancel)
    assert.ok(
      [path, JSON.stringify(p)].some((x) => x.includes(id)),
      "cancel must identify the owned exchange order",
    );
}
for (const [exchange, create] of Object.entries(factories))
  for (const market of ["spot", "perp"]) {
    if (exchange === "hyperliquid") continue;
    test(
      exchange +
        " " +
        market +
        " signed order lifecycle preserves SDK attribution",
      async (t) => {
        let phase = "count",
          ioc = false;
        const spot = market === "spot",
          symbol = spot ? "ETH-USD" : "ETH-USDT";
        const { url, calls } = await server(t, (r) => {
          verifyRequest(exchange, spot, phase, r, ioc);
          return reply(exchange, spot, phase);
        });
        const venue = create(market, "ETH", credentials(exchange), url);
        assert.equal(await venue.openCount(), 0);
        for (const fallback of [false, true]) {
          ioc = fallback;
          phase = "place";
          assert.equal(
            String(
              await venue.place(symbol, {
                price: "100",
                side: "buy",
                size: "2",
                ioc,
              }),
            ),
            id,
          );
          phase = "inspect";
          assert.deepEqual(await venue.inspect(symbol, id), {
            terminal: true,
            filled: 1,
          });
          phase = "cancel";
          await venue.cancel(symbol, id);
        }
        assert.equal(calls.length, 7);
      },
    );
  }
for (const market of ["spot", "perp"]) {
  test(
    "hyperliquid " +
      market +
      " wallet referral, builder approval and attributed orders",
    async (t) => {
      let approved = false;
      const { url, calls } = await server(t, ({ path, body }) => {
        if (path === "/info")
          return {
            allPerpMetas: [perpMeta],
            spotMeta,
            perpDexs: [null],
            userRole: { role: "user" },
            maxBuilderFee: approved ? 100 : 0,
            openOrders: [],
            orderStatus: {
              status: "order",
              order: { status: "filled", order: { origSz: "1", sz: "0" } },
            },
          }[body.type];
        assert.equal(path, "/exchange");
        assert.ok(body.signature.r && body.signature.s);
        const a = body.action;
        if (a.type === "approveBuilderFee") {
          assert.equal(a.maxFeeRate, "0.1%");
          approved = true;
        }
        if (a.type === "setReferrer") assert.equal(a.code, "SIEBLY");
        if (a.type === "order")
          return {
            status: "ok",
            response: {
              type: "order",
              data: { statuses: [{ resting: { oid: Number(id) } }] },
            },
          };
        if (a.type === "cancel") {
          assert.equal(a.cancels[0].o, Number(id));
          return {
            status: "ok",
            response: { type: "cancel", data: { statuses: ["success"] } },
          };
        }
        return { status: "ok", response: { type: "default" } };
      });
      const v = factories.hyperliquid(
          market,
          "ETH",
          credentials("hyperliquid"),
          url,
        ),
        symbol = market === "spot" ? "@3" : "ETH";
      assert.equal(await v.openCount(), 0);
      for (const ioc of [false, true]) {
        assert.equal(
          String(
            await v.place(symbol, {
              price: "100",
              side: "buy",
              size: "2",
              ioc,
            }),
          ),
          id,
        );
        assert.deepEqual(await v.inspect(symbol, id), {
          terminal: true,
          filled: 1,
        });
        await v.cancel(symbol, id);
      }
      const actions = calls.flatMap((x) =>
          x.body.action ? [x.body.action] : [],
        ),
        orders = actions.filter((a) => a.type === "order");
      assert.ok(approved);
      assert.equal(actions.filter((a) => a.type === "setReferrer").length, 1);
      assert.deepEqual(
        orders.map((a) => a.orders[0].t.limit.tif),
        ["Alo", "Ioc"],
      );
      assert.deepEqual(orders[1].builder, {
        b: "0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2",
        f: 100,
      });
    },
  );
}
