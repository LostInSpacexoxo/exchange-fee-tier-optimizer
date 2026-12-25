import { Decimal } from "decimal.js";
import {
  check,
  num,
  positive,
  type Side,
  type Snapshot,
  type Market,
  type Exchange,
} from "./types.js";
export interface Settings {
  side: Side;
  notionalUsd: number;
  maxNotionalUsd: number;
  maxOpenOrders: number;
  maxChases: number;
  maxChaseBps: number;
  maxSlippageBps: number;
  maxSpreadBps: number;
  requoteMs: number;
  offsetBps: number;
  fallbackIoc: boolean;
  fillProbability: number;
}
export function settings(input: Partial<Settings> = {}): Settings {
  const s: Settings = {
    side: "buy",
    notionalUsd: 100,
    maxNotionalUsd: 100,
    maxOpenOrders: 5,
    maxChases: 3,
    maxChaseBps: 25,
    maxSlippageBps: 50,
    maxSpreadBps: 50,
    requoteMs: 1000,
    offsetBps: 0,
    fallbackIoc: false,
    fillProbability: 0.5,
    ...input,
  };
  check(
    ["buy", "sell"].includes(s.side) && typeof s.fallbackIoc === "boolean",
    "Invalid side or fallback mode",
  );
  for (const [key, v] of Object.entries(s))
    if (key !== "side" && key !== "fallbackIoc") {
      check(typeof v === "number", "Expected numeric setting");
      num(v);
    }
  positive(s.notionalUsd);
  positive(s.maxNotionalUsd);
  check(
    s.maxNotionalUsd <= 10000 &&
      Number.isInteger(s.maxOpenOrders) &&
      s.maxOpenOrders >= 1 &&
      s.maxOpenOrders <= 50 &&
      Number.isInteger(s.maxChases) &&
      s.maxChases <= 10 &&
      Number.isInteger(s.requoteMs) &&
      s.requoteMs <= 2147483647 &&
      s.fillProbability <= 1,
    "Setting outside allowed bounds",
  );
  return s;
}
export function round(value: Decimal.Value, step: number, up = false) {
  const units = new Decimal(value).div(positive(step));
  return (up ? units.ceil() : units.floor()).times(step).toNumber();
}
export const mid = (b: Snapshot) =>
  new Decimal(b.asks[0][0]).plus(b.bids[0][0]).div(2).toNumber();
export function walk(b: Snapshot, side: Side, quantity: number) {
  let left = new Decimal(positive(quantity)),
    total = new Decimal(0),
    last = 0;
  for (const [price, size] of side === "buy" ? b.asks : b.bids) {
    const take = Decimal.min(left, size);
    total = total.plus(take.times(price));
    left = left.minus(take);
    last = price;
    if (left.isZero()) break;
  }
  check(left.isZero(), "Insufficient displayed depth");
  return { average: total.div(quantity).toNumber(), last };
}
function passive(b: Snapshot, s: Settings) {
  const buy = s.side === "buy";
  return round(
    new Decimal(buy ? b.bids[0][0] : b.asks[0][0]).times(
      new Decimal(1).plus(
        new Decimal(s.offsetBps).times(buy ? -1 : 1).div(10000),
      ),
    ),
    b.tick,
    !buy,
  );
}
export function quote(
  b: Snapshot,
  s: Settings,
  arrival: number,
  quantity: number,
  ioc: boolean,
) {
  const buy = s.side === "buy";
  const spreadBps = new Decimal(b.asks[0][0])
    .minus(b.bids[0][0])
    .div(mid(b))
    .times(10000);
  check(spreadBps.lte(s.maxSpreadBps), "Spread bound exceeded");
  const price = ioc
    ? round(walk(b, s.side, quantity).last, b.tick, buy)
    : passive(b, s);
  const distance = new Decimal(price)
    .minus(arrival)
    .div(positive(arrival))
    .times(10000);
  check(
    ioc
      ? distance.times(buy ? 1 : -1).lte(s.maxSlippageBps) &&
          new Decimal(price)
            .minus(mid(b))
            .times(buy ? 10000 : -10000)
            .div(mid(b))
            .lte(s.maxSlippageBps)
      : distance.abs().lte(s.maxChaseBps),
    ioc ? "Slippage bound exceeded" : "Chase bound exceeded",
  );
  check(
    price > 0 &&
      quantity > 0 &&
      quantity >= b.minSize &&
      new Decimal(quantity).times(price).gte(b.minNotional),
    "Below instrument minimum",
  );
  return { price, quantity, ioc };
}
export function plan(b: Snapshot, input: Partial<Settings> = {}) {
  const s = settings(input);
  check(s.notionalUsd <= s.maxNotionalUsd, "Notional cap exceeded");
  const arrivalMid = mid(b),
    price = passive(b, s);
  const quantity = round(
    Decimal.min(
      new Decimal(s.notionalUsd).div(arrivalMid),
      new Decimal(s.maxNotionalUsd).div(positive(price)),
    ),
    b.lot,
  );
  positive(quantity);
  return {
    dryRun: true,
    symbol: b.symbol,
    arrivalMid,
    ...s,
    ...quote(b, s, arrivalMid, quantity, false),
  };
}
export interface Fees {
  maker: number;
  taker: number;
}
// Illustrative regular-volume schedules, in basis points. Users can supply account-specific rates.
export const rates: Record<Exchange, Record<Market, [number, number]>> = {
  gateio: { spot: [10, 10], perp: [2, 5] },
  kucoin: { spot: [10, 10], perp: [2, 6] },
  coinbase: { spot: [50, 90], perp: [9.5, 10] },
  hyperliquid: { spot: [4, 7], perp: [1.5, 4.5] },
  kraken: { spot: [40, 80], perp: [2, 5] },
  htx: { spot: [20, 20], perp: [2, 6] },
  binance: { spot: [10, 10], perp: [2, 5] },
  bybit: { spot: [10, 10], perp: [2, 5.5] },
  okx: { spot: [8, 10], perp: [2, 5] },
  bitget: { spot: [10, 10], perp: [2, 6] },
};
export const vipRates: typeof rates = {
  gateio: { spot: [9.9, 9.9], perp: [2, 5] },
  kucoin: { spot: [9.5, 10], perp: [1.8, 6] },
  coinbase: { spot: [6, 10], perp: [4.5, 5] },
  hyperliquid: { spot: [3, 6], perp: [1.2, 4] },
  kraken: { spot: [30, 60], perp: [1.75, 4.5] },
  htx: { spot: [16, 17], perp: [2, 5.5] },
  binance: { spot: [9, 10], perp: [1.8, 5] },
  bybit: { spot: [6.75, 8], perp: [1.8, 4] },
  okx: { spot: [6.75, 8], perp: [1.6, 4.5] },
  bitget: { spot: [8, 8], perp: [1.9, 6] },
};
export type FeeTier = "standard" | "vip1";
export function compare(
  exchange: Exchange,
  market: Market,
  b: Snapshot,
  input: Partial<Settings> = {},
  override: Partial<Fees> = {},
  tier: FeeTier = "standard",
) {
  const s = settings(input),
    [m, t] = (tier === "vip1" ? vipRates : rates)[exchange][market],
    maker = override.maker ?? m,
    taker = override.taker ?? t;
  check(Number.isFinite(maker) && Number.isFinite(taker), "Invalid fee rate");
  const arrival = mid(b),
    quantity = round(new Decimal(s.notionalUsd).div(arrival), b.lot),
    sign = s.side === "buy" ? 1 : -1;
  const undersized = quantity <= 0 || quantity < b.minSize;
  const value = arrival * quantity,
    makerPrice = passive(b, s),
    touch = s.side === "buy" ? b.asks[0][0] : b.bids[0][0];
  const builderFeeBps =
    exchange === "hyperliquid" && (market === "perp" || s.side === "sell")
      ? 10
      : 0;
  function costs(price: number, fee: number, reference: number) {
    return {
      feeUsd: (quantity * price * (fee + builderFeeBps)) / 10000,
      spreadUsd: sign * (reference - arrival) * quantity,
      slippageUsd: sign * (price - reference) * quantity,
    };
  }
  const makerCost = costs(
    makerPrice,
    maker,
    s.side === "buy" ? b.bids[0][0] : b.asks[0][0],
  );
  const sum = (c: typeof makerCost) => c.feeUsd + c.spreadUsd + c.slippageUsd;
  const common = {
    tier,
    tick: b.tick,
    lot: b.lot,
    minSize: b.minSize,
    minNotional: b.minNotional,
    contract: b.contract,
    exchange,
    market,
    symbol: b.symbol,
    quantity,
    arrivalMid: arrival,
    makerBps: maker,
    builderFeeBps,
    takerBps: taker,
    spreadBps: ((b.asks[0][0] - b.bids[0][0]) / arrival) * 10000,
  };
  function row(
    strategy: string,
    c: typeof makerCost,
    probability: number,
    chaseCostUsd = 0,
    breakEvenFillProbability: number | null = null,
    reason: string | null = null,
  ) {
    const costUsd = reason ? null : sum(c) + chaseCostUsd;
    return {
      ...common,
      strategy,
      ...c,
      fillProbability: probability,
      chaseCostUsd,
      breakEvenFillProbability,
      costUsd,
      costBps: costUsd === null ? null : (costUsd / value) * 10000,
      reason,
    };
  }
  const rows = [
    row(
      "maker",
      makerCost,
      1,
      0,
      null,
      undersized || makerPrice <= 0 || makerPrice * quantity < b.minNotional
        ? "Below instrument minimum"
        : null,
    ),
  ];
  let walked;
  try {
    walked = walk(b, s.side, quantity);
  } catch {
    walked = null;
  }
  const takerCost = costs(walked?.average ?? touch, taker, touch);
  rows.push(
    row(
      "taker",
      takerCost,
      1,
      0,
      null,
      undersized
        ? "Below instrument minimum"
        : !walked
          ? "Insufficient displayed depth"
          : quantity * (walked?.average ?? 0) < b.minNotional
            ? "Below instrument minimum"
            : null,
    ),
  );
  // p is the probability of filling during the entire maker window. Charge adverse movement
  // on a missed maker fill that crosses, using the configured chase budget as a stress estimate.
  const p = s.fillProbability,
    miss = 1 - p,
    slippageRoom = walked
      ? Math.max(
          0,
          s.maxSlippageBps -
            ((sign * (walked.last - arrival)) / arrival) * 10000,
        )
      : 0,
    penalty =
      s.maxChases > 0
        ? (value * Math.min(s.maxChaseBps, slippageRoom)) / 10000
        : 0;
  const fallback = sum(takerCost) + penalty,
    delta = fallback - sum(makerCost);
  let reason = rows[0].reason;
  try {
    quote(b, s, arrival, quantity, false);
    if (s.fallbackIoc && miss > 0) quote(b, s, arrival, quantity, true);
  } catch (e) {
    reason = (e as Error).message;
  }
  const weight = s.fallbackIoc ? miss : 0;
  rows.push(
    row(
      "post-only-first",
      {
        feeUsd: p * makerCost.feeUsd + weight * takerCost.feeUsd,
        spreadUsd: p * makerCost.spreadUsd + weight * takerCost.spreadUsd,
        slippageUsd: p * makerCost.slippageUsd + weight * takerCost.slippageUsd,
      },
      s.fallbackIoc ? 1 : p,
      weight * penalty,
      walked && delta > 0 && penalty <= delta ? penalty / delta : null,
      reason,
    ),
  );
  return rows;
}
