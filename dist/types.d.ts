export declare const exchanges: readonly ["gateio", "kucoin", "coinbase", "hyperliquid", "kraken", "htx", "binance", "bybit", "okx", "bitget"];
export type Exchange = (typeof exchanges)[number];
export type Market = "spot" | "perp";
export type Side = "buy" | "sell";
export interface Instrument {
    symbol: string;
    tick: number;
    lot: number;
    minSize: number;
    minNotional: number;
    contract: number;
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
    inspect(symbol: string, id: string): Promise<{
        terminal: boolean;
        filled: number;
    }>;
    cancel(symbol: string, id: string): Promise<unknown>;
}
export declare class InputError extends Error {
}
export declare function check(value: unknown, message: string): asserts value;
export declare function num(value: unknown, min?: number): number;
export declare const positive: (value: unknown) => number;
export declare const unit: (places: unknown) => number;
export declare function instrument(symbol: string, tick: unknown, step: unknown, min: unknown, notional: unknown, contract?: unknown): Instrument;
type RawLevel = readonly unknown[] | {
    price: string;
    size: string;
} | {
    p: string;
    s: number | string;
} | {
    px: string;
    sz: string;
};
export declare function book(r: Instrument, bids: readonly RawLevel[], asks: readonly RawLevel[]): Snapshot;
export declare function state(status: unknown, filled: unknown, terminal: readonly unknown[], active: readonly unknown[]): {
    terminal: boolean;
    filled: number;
};
export type Credentials = {
    apiKey?: string;
    apiSecret?: string;
    apiPass?: string;
    account?: string;
    privateKey?: string;
};
export type Factory = (market: Market, base: string, auth: Credentials, baseUrl?: string) => Venue;
export {};
