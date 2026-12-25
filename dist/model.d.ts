import { Decimal } from "decimal.js";
import { type Side, type Snapshot, type Market, type Exchange } from "./types.js";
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
export declare function settings(input?: Partial<Settings>): Settings;
export declare function round(value: Decimal.Value, step: number, up?: boolean): number;
export declare const mid: (b: Snapshot) => number;
export declare function walk(b: Snapshot, side: Side, quantity: number): {
    average: number;
    last: number;
};
export declare function quote(b: Snapshot, s: Settings, arrival: number, quantity: number, ioc: boolean): {
    price: number;
    quantity: number;
    ioc: boolean;
};
export declare function plan(b: Snapshot, input?: Partial<Settings>): {
    price: number;
    quantity: number;
    ioc: boolean;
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
    dryRun: boolean;
    symbol: string;
    arrivalMid: number;
};
export interface Fees {
    maker: number;
    taker: number;
}
export declare const rates: Record<Exchange, Record<Market, [number, number]>>;
export declare const vipRates: typeof rates;
export type FeeTier = "standard" | "vip1";
export declare function compare(exchange: Exchange, market: Market, b: Snapshot, input?: Partial<Settings>, override?: Partial<Fees>, tier?: FeeTier): {
    fillProbability: number;
    chaseCostUsd: number;
    breakEvenFillProbability: number | null;
    costUsd: number | null;
    costBps: number | null;
    reason: string | null;
    feeUsd: number;
    spreadUsd: number;
    slippageUsd: number;
    strategy: string;
    tier: FeeTier;
    tick: number;
    lot: number;
    minSize: number;
    minNotional: number;
    contract: number;
    exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
    market: Market;
    symbol: string;
    quantity: number;
    arrivalMid: number;
    makerBps: number;
    builderFeeBps: number;
    takerBps: number;
    spreadBps: number;
}[];
