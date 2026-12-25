# exchange-fee-tier-optimizer

Compare spot and linear perpetual execution costs across ten venues. Plan a passive limit order, simulate a bounded requote sequence, or explicitly authorize live execution. Install v0.1.0 from GitHub with Node.js 20 or newer. The repository includes the compiled CLI and TypeScript declarations.

```sh
npm install -g github:LostInSpacexoxo/exchange-fee-tier-optimizer
exchange-fee-tier-optimizer --help

npx github:LostInSpacexoxo/exchange-fee-tier-optimizer --help
```

**Hyperliquid disclosure.** `@siebly/hyperliquid-api` sets referral code **SIEBLY** and can approve a **0.1% builder fee** with the main wallet. On the first trading action the SDK attempts referral registration. It checks approval before attaching its builder to an order. An agent wallet cannot grant approval. The CLI repeats this disclosure on stderr with `--live`. [SDK attribution](https://github.com/sieblyio/hyperliquid-api#readme) · [Hyperliquid builder codes](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/builder-codes)

## Compare, plan and simulate

These commands use public data. JSON goes to stdout. The default base is ETH, the market is spot, and the side is buy. Each new execution needs a fresh journal path.

```sh
exchange-fee-tier-optimizer compare-fees --symbol ETH --market perp --notional-usd 10000 --fallback-ioc
exchange-fee-tier-optimizer compare-fees --exchanges bybit,binance,okx --symbol BTC --market spot --side sell --notional-usd 500 --tier vip1
exchange-fee-tier-optimizer plan --exchange gateio --symbol ETH --market spot --notional-usd 75 --max-chases 2 --fallback-ioc
exchange-fee-tier-optimizer execute --exchange gateio --symbol ETH --market spot --notional-usd 75 --max-chases 2 --fallback-ioc --journal eth-demo.jsonl
exchange-fee-tier-optimizer status --journal eth-demo.jsonl
exchange-fee-tier-optimizer execute --resume --journal eth-demo.jsonl
exchange-fee-tier-optimizer cancel --journal eth-demo.jsonl
```

### Reading the ranking

`ranked` contains one row per venue and strategy, sorted by estimated cost in bps against that venue's arrival mid. One bp is 0.01%. Quantities and displayed depth use base units. USD, USDC and USDT are valued at par. The reported `contract` converts native order units to base. A zero minimum notional indicates no additional quote minimum in the adapter. A null cost and a reason identify an infeasible strategy. If a venue request fails, other venues still appear and the CLI exits 1 with an `errors` array.

- **Maker** assumes a fill at the resting limit. A buy starts at the best bid, a sell at the best ask. A positive offset moves farther from the opposite side. A negative cost represents an improvement over arrival mid.
- **Taker** consumes displayed levels until the lot-rounded size is filled. Spread cost is the distance from mid to touch. Slippage is the additional distance from touch to the volume-weighted fill price. Fees apply to executed value.
- **Post-only-first** uses `--fill-probability` (default 0.5) for the probability of filling during the entire maker window. With fallback, the model weights maker cost by this probability and taker cost by the remaining probability. It stress-prices the missed maker fill using the chase budget remaining inside the slippage bound. If maker cost is M, taker cost T and the adverse chase cost C, the break-even probability is C / (T + C − M) when defined. Without fallback, a miss leaves the target unfilled and incurs zero execution cost. Read fill probability alongside cost when comparing strategies with different completion rates.

### Fee presets and overrides

`--tier standard` is the entry-level preset. `--tier vip1` selects a first VIP scenario (Prime 1 for HTX, Tier 1 for Hyperliquid and Tier 2 for Kraken). These static modeling assumptions cover percentage trading fees. Account eligibility, regional pricing, fixed per-contract charges, funding, taxes and token discounts can change the realized cost. On Hyperliquid the estimate includes a separate 10 bps builder charge for perp trades and spot sells, assuming approval. Each JSON row shows the rates used.

| Venue       | Standard spot maker / taker (bps) | Standard perp maker / taker (bps) | Fee schedule                                                                |
| ----------- | --------------------------------: | --------------------------------: | --------------------------------------------------------------------------- |
| Gate.io     |                           10 / 10 |                             2 / 5 | [Gate](https://www.gate.com/fee)                                            |
| KuCoin      |                           10 / 10 |                             2 / 6 | [KuCoin](https://www.kucoin.com/vip/level)                                  |
| Coinbase    |                           50 / 90 |                          9.5 / 10 | [Coinbase Advanced](https://www.coinbase.com/advanced-vip)                  |
| Hyperliquid |                             4 / 7 |                         1.5 / 4.5 | [Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/fees) |
| Kraken      |                           40 / 80 |                             2 / 5 | [Kraken Pro](https://www.kraken.com/pro/fees)                               |
| HTX         |                           20 / 20 |                             2 / 6 | [HTX Prime](https://www.htx.com/fee/)                                       |
| Binance     |                           10 / 10 |                             2 / 5 | [Binance](https://www.binance.com/en/vip-institutional-services)            |
| Bybit       |                           10 / 10 |                           2 / 5.5 | [Bybit](https://www.bybit.com/en/help-center/article/Trading-Fee-Structure) |
| OKX         |                            8 / 10 |                             2 / 5 | [OKX](https://www.okx.com/fees)                                             |
| Bitget      |                           10 / 10 |                             2 / 6 | [Bitget](https://www.bitget.com/fee/)                                       |

For account-specific rates, save the following as `fees.json`. Values are bps and negative maker rates represent rebates. A JSON value overrides its preset. A command-line rate overrides that value across selected venues.

```json
{
  "bybit": { "spot": { "maker": -0.5, "taker": 4 } },
  "kraken": { "spot": { "maker": 12, "taker": 22 } }
}
```

```sh
exchange-fee-tier-optimizer compare-fees --exchanges bybit,kraken --fee-tiers fees.json
exchange-fee-tier-optimizer compare-fees --exchange gateio --maker-bps 1 --taker-bps 4
```

## Execution limits

| Option               | Default | Enforcement                                                                                         |
| -------------------- | ------: | --------------------------------------------------------------------------------------------------- |
| `--notional-usd`     |     100 | Arrival target before lot rounding                                                                  |
| `--max-notional-usd` |     100 | Hard ceiling 10,000. Caps filled quantity valued at its submitted limits plus the next limit order  |
| `--max-open-orders`  |       5 | Hard ceiling 50. Check the venue account's trading market before each live placement                |
| `--max-chases`       |       3 | Hard ceiling 10 replacements after the first maker order                                            |
| `--max-chase-bps`    |      25 | Maximum absolute maker limit distance from the original mid                                         |
| `--max-slippage-bps` |      50 | Worst IOC limit relative to both arrival and current mid                                            |
| `--max-spread-bps`   |      50 | Maximum full BBO spread at each submission                                                          |
| `--offset-bps`       |       0 | Nonnegative passive offset, rounded outward to a tick                                               |
| `--requote-ms`       |    1000 | Delay before inspecting a resting maker order                                                       |
| `--fallback-ioc`     |     off | At most one price-limited IOC after exhausting the chase budget or hitting the chase-distance limit |

`plan` always returns a dry run. The executor refreshes the book, rounds down to the lot and rechecks the instrument minimums on every attempt. Dry-run maker fills use displayed opposite-side quantity at or through the resting price on the next snapshot. An unchanged book gives no simulated maker fill. The IOC requires enough displayed depth inside its limit. Queue position and latency can change actual fills. The open-order check is a point-in-time account query. Concurrent trading from another journal or application can change that count.

### Journal and recovery

The append-only JSONL stores the original settings, arrival mid, target, instrument, submission intent, exchange ID, cumulative fills per order, cancellation requests and completion reason. An attempt of zero identifies the initial order. Later passive attempts identify chases. The journal and exclusive sibling `.lock` file are created with mode 0600. Use a private directory on a local filesystem with POSIX file permissions.

Each intent is flushed to disk before submission. Acknowledgements are flushed before inspection or cancellation. Resume inspects the last owned order, reconciles cumulative fills, confirms a terminal state and sizes the replacement from the remaining target. Both mode and account must match. A finished journal can be resumed idempotently.

If the process dies holding a lock, verify that its recorded PID is no longer operating on the journal before removing the stale lock. An intent without an acknowledged ID is ambiguous. The executor stops so the operator can reconcile that submission using the venue account's order history. It never searches for a similar open order to cancel. A live order can remain open after a network error or interruption. Use the same journal to inspect, resume or cancel it.

## Live credentials

Only `execute` and `cancel` accept live authorization. Both `--live` and `--confirm-live` must be present. A dry-run cancel on a live journal previews the recorded open orders. All placements, inspections and cancellations use the SDK. There is no bulk account cancellation, telemetry or postinstall hook.

Set the following environment variables in the invoking process. A credentials manager can supply the values. Public commands and simulations need none.

| Exchange    | Required key and secret                         | Additional live variables                                                                                                                                                                                                                   |
| ----------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gateio      | `GATEIO_API_KEY`, `GATEIO_API_SECRET`           | —                                                                                                                                                                                                                                           |
| kucoin      | `KUCOIN_API_KEY`, `KUCOIN_API_SECRET`           | `KUCOIN_API_PASSPHRASE`                                                                                                                                                                                                                     |
| coinbase    | `COINBASE_API_KEY`, `COINBASE_API_SECRET`       | CDP key name and signing key in the two variables                                                                                                                                                                                           |
| hyperliquid | `HYPERLIQUID_API_KEY`, `HYPERLIQUID_API_SECRET` | `HYPERLIQUID_ACCOUNT_ID` (trading account address), `HYPERLIQUID_PRIVATE_KEY` (signing wallet). The key/secret pair is required by the common live gate. The account address and signing key can also supply those two values respectively. |
| kraken      | `KRAKEN_API_KEY`, `KRAKEN_API_SECRET`           | Use credentials for the selected Kraken market                                                                                                                                                                                              |
| htx         | `HTX_API_KEY`, `HTX_API_SECRET`                 | `HTX_ACCOUNT_ID` for spot                                                                                                                                                                                                                   |
| binance     | `BINANCE_API_KEY`, `BINANCE_API_SECRET`         | —                                                                                                                                                                                                                                           |
| bybit       | `BYBIT_API_KEY`, `BYBIT_API_SECRET`             | —                                                                                                                                                                                                                                           |
| okx         | `OKX_API_KEY`, `OKX_API_SECRET`                 | `OKX_API_PASSPHRASE`                                                                                                                                                                                                                        |
| bitget      | `BITGET_API_KEY`, `BITGET_API_SECRET`           | `BITGET_API_PASSPHRASE`                                                                                                                                                                                                                     |

For live use, supply trade and order-read permissions for the instrument. Perp orders can create exposure. HTX uses cross-margin opening orders, OKX swaps use cross margin, and Bitget uses crossed USDT futures. KuCoin futures and HTX request 1× leverage on placement. Account position mode and product access must permit the requested order type.

```sh
exchange-fee-tier-optimizer execute --exchange gateio --market spot --symbol ETH --notional-usd 25 --max-notional-usd 25 --max-chases 0 --journal eth-live.jsonl --live --confirm-live
exchange-fee-tier-optimizer cancel --journal eth-live.jsonl --live --confirm-live
```

## SDKs and instruments

This project uses the Siebly SDKs because their typed clients, request signing and WebSocket reconnect support make the exchanges easy to work with. This CLI takes REST snapshots. The clients retain their original broker and referral attribution.

| Exchange    | Spot / perpetual instruments                                                                                                                                                   | npm                                                                              | GitHub                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Gate.io     | USDT pair / USDT linear contract. A nonpositive minimum defaults to one contract times the quanto multiplier.                                                                  | [gateio-api](https://www.npmjs.com/package/gateio-api)                           | [source](https://github.com/sieblyio/gateio-api)      |
| KuCoin      | USDT pair / linear USDTM contract                                                                                                                                              | [kucoin-api](https://www.npmjs.com/package/kucoin-api)                           | [source](https://github.com/sieblyio/kucoin-api)      |
| Coinbase    | Advanced Trade USD pair / active CDE perpetual, e.g. ETP-20DEC30-CDE. Selection checks the CDE suffix and a populated funding rate or a standalone “perp” in the display name. | [coinbase-api](https://www.npmjs.com/package/coinbase-api)                       | [source](https://github.com/sieblyio/coinbase-api)    |
| Hyperliquid | USDC spot pair, including UETH and UBTC / native perp                                                                                                                          | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [source](https://github.com/sieblyio/hyperliquid-api) |
| Kraken      | USD pair / PF linear perpetual                                                                                                                                                 | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api)           | [source](https://github.com/sieblyio/kraken-api)      |
| HTX         | USDT pair / USDT linear swap                                                                                                                                                   | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api)                 | [source](https://github.com/sieblyio/htx-api)         |
| Binance     | USDT pair / USDⓈ-M perpetual                                                                                                                                                   | [binance](https://www.npmjs.com/package/binance)                                 | [source](https://github.com/sieblyio/binance)         |
| Bybit       | v5 spot / linear USDT perpetual                                                                                                                                                | [bybit-api](https://www.npmjs.com/package/bybit-api)                             | [source](https://github.com/sieblyio/bybit-api)       |
| OKX         | USDT pair / USDT-SWAP                                                                                                                                                          | [okx-api](https://www.npmjs.com/package/okx-api)                                 | [source](https://github.com/sieblyio/okx-api)         |
| Bitget      | v2 spot / USDT-FUTURES perpetual                                                                                                                                               | [bitget-api](https://www.npmjs.com/package/bitget-api)                           | [source](https://github.com/sieblyio/bitget-api)      |

## Library

```js
import { compareFees, publicSnapshot, plan } from "exchange-fee-tier-optimizer";

const target = { exchange: "gateio", market: "spot", base: "ETH" };
const snapshot = await publicSnapshot(target);
console.log(plan(snapshot, { notionalUsd: 75, maxChases: 2 }));
const { ranked, errors } = await compareFees({
  base: "ETH",
  market: "spot",
  exchanges: ["gateio", "bybit"],
  tier: "vip1",
  settings: { notionalUsd: 500, fallbackIoc: true },
});
console.log(ranked, errors);
```

Use `compare(exchange, market, snapshot, settings, feeOverrides, tier)` for deterministic calculations on captured data. `execute(target, { journal, settings })`, `status(path)` and `cancel({ journal })` expose the same journal workflow in Node.

## Verification

```sh
npm ci --ignore-scripts
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The offline suite uses ephemeral credentials and loopback exchange servers, including both trading markets on all ten SDKs. The package check inspects the tarball allowlist, scans its contents, installs it with an isolated npm cache and scripts disabled, and exercises the installed CLI and ESM library.

The following opt-in smoke test contacts public exchange APIs. It compares all ten venues on ETH spot and perp, then plans and simulates orders. It exits 2 unless explicitly enabled.

```sh
FEE_OPT_LIVE_DATA=1 npm run test:live
```

### Verified live output (2026-12-25)

```sh
FEE_OPT_LIVE_DATA=1 npm run test:live
# Verified ten spot comparisons.
# Verified ten perp comparisons.
```

Excerpt from `exchange-fee-tier-optimizer compare-fees --symbol ETH --market perp --notional-usd 10000 --fallback-ioc`:

```json
{
  "errors": [],
  "rankedCount": 30,
  "exchangesCovered": 10,
  "top3": [
    {
      "exchange": "kraken",
      "market": "perp",
      "symbol": "PF_ETHUSD",
      "strategy": "maker",
      "arrivalMid": 1569.95,
      "makerBps": 2,
      "takerBps": 5,
      "costBps": 1.6815
    },
    {
      "exchange": "htx",
      "market": "perp",
      "symbol": "ETH-USDT",
      "strategy": "maker",
      "arrivalMid": 1570.035,
      "makerBps": 2,
      "takerBps": 6,
      "costBps": 1.7133
    },
    {
      "exchange": "kucoin",
      "market": "perp",
      "symbol": "ETHUSDTM",
      "strategy": "maker",
      "arrivalMid": 1570.875,
      "makerBps": 2,
      "takerBps": 6,
      "costBps": 1.7135
    }
  ]
}
```

Output from `exchange-fee-tier-optimizer plan --exchange gateio --symbol ETH --market spot --notional-usd 75 --max-chases 2 --fallback-ioc`:

```json
{
  "exchange": "gateio",
  "market": "spot",
  "base": "ETH",
  "tick": 0.01,
  "lot": 0.0001,
  "contract": 1,
  "minSize": 0.001,
  "minNotional": 3,
  "dryRun": true,
  "symbol": "ETH_USDT",
  "arrivalMid": 1570.505,
  "side": "buy",
  "notionalUsd": 75,
  "maxNotionalUsd": 100,
  "maxOpenOrders": 5,
  "maxChases": 2,
  "maxChaseBps": 25,
  "maxSlippageBps": 50,
  "maxSpreadBps": 50,
  "requoteMs": 1000,
  "offsetBps": 0,
  "fallbackIoc": true,
  "fillProbability": 0.5,
  "price": 1570.5,
  "quantity": 0.0477,
  "ioc": false
}
```

MIT license.
