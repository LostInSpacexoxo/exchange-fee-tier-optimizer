import { type Settings, type Fees, type FeeTier } from "./model.js";
import { type Exchange, type Market } from "./types.js";
export type FeeOverrides = Partial<Record<Exchange, Partial<Record<Market, Partial<Fees>>>>>;
export interface ComparisonOptions {
    base: string;
    market: Market;
    exchanges?: readonly Exchange[];
    settings?: Partial<Settings>;
    tier?: FeeTier;
    fees?: Partial<Fees>;
    overrides?: FeeOverrides;
}
export declare function compareFees(options: ComparisonOptions): Promise<{
    base: string;
    market: Market;
    ranked: {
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
    errors: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        reason: string;
    }[];
}>;
