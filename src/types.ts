import { Decimal } from "decimal.js";

export const exchanges = [
  "gateio",
  "kucoin",
  "coinbase",
  "hyperliquid",
  "kraken",
  "htx",
  "binance",
  "bybit",
  "okx",
  "bitget",
] as const;
export type Exchange = (typeof exchanges)[number];
export type Market = "spot" | "perp";
export type Side = "buy" | "sell";
export interface Instrument {
  symbol: string;
  tick: number;
  lot: number;
  minSize: number;
  minNotional: number;
  contract: number; // base units per native quantity
}
export type Level = [price: number, baseQuantity: number];
export interface Snapshot extends Instrument {
  bids: Level[];
  asks: Level[];
}
export interface Submission {
  side: Side;
  price: string;
  size: string;
  ioc: boolean;
}
export interface Venue {
  snapshot(): Promise<Snapshot>;
  openCount(): Promise<number>;
  place(symbol: string, order: Submission): Promise<unknown>;
  inspect(
    symbol: string,
    id: string,
  ): Promise<{ terminal: boolean; filled: number }>;
  cancel(symbol: string, id: string): Promise<unknown>;
}
export class InputError extends Error {}
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new InputError(message);
}
export function num(value: unknown, min = 0) {
  check(
    (typeof value === "number" ||
      (typeof value === "string" && value.trim() !== "")) &&
      Number.isFinite(Number(value)) &&
      Number(value) >= min,
    "Invalid numeric data",
  );
  return Number(value);
}
export const positive = (value: unknown) => num(value, Number.MIN_VALUE);
export const unit = (places: unknown) =>
  new Decimal(10).pow(-num(places)).toNumber();
export function instrument(
  symbol: string,
  tick: unknown,
  step: unknown,
  min: unknown,
  notional: unknown,
  contract: unknown = 1,
): Instrument {
  const scale = positive(contract);
  return {
    symbol,
    tick: positive(tick),
    lot: new Decimal(positive(step)).times(scale).toNumber(),
    minSize: new Decimal(num(min)).times(scale).toNumber(),
    minNotional: num(notional),
    contract: scale,
  };
}
type RawLevel =
  | readonly unknown[]
  | { price: string; size: string }
  | { p: string; s: number | string }
  | { px: string; sz: string };
export function book(
  r: Instrument,
  bids: readonly RawLevel[],
  asks: readonly RawLevel[],
): Snapshot {
  function levels(rows: readonly RawLevel[], sign: number): Level[] {
    return rows
      .map((row): Level => {
        const [price, size] =
          "px" in row
            ? [row.px, row.sz]
            : "p" in row
              ? [row.p, row.s]
              : "price" in row
                ? [row.price, row.size]
                : row;
        return [
          positive(price),
          new Decimal(num(size)).times(r.contract).toNumber(),
        ];
      })
      .filter(([, size]) => size > 0)
      .sort((a, b) => sign * (a[0] - b[0]));
  }
  const b = levels(bids, -1),
    a = levels(asks, 1);
  check(b.length && a.length && b[0][0] < a[0][0], "Empty or crossed book");
  return { ...r, bids: b, asks: a };
}
export function state(
  status: unknown,
  filled: unknown,
  terminal: readonly unknown[],
  active: readonly unknown[],
) {
  check(
    terminal.includes(status) || active.includes(status),
    "Unrecognized order status",
  );
  return { terminal: terminal.includes(status), filled: num(filled) };
}
export type Credentials = {
  apiKey?: string;
  apiSecret?: string;
  apiPass?: string;
  account?: string;
  privateKey?: string;
};
export type Factory = (
  market: Market,
  base: string,
  auth: Credentials,
  baseUrl?: string,
) => Venue;
