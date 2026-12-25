import { type Exchange, type Market, type Credentials } from "../types.js";
export declare const factories: {
    gateio: import("../types.js").Factory;
    kucoin: import("../types.js").Factory;
    coinbase: import("../types.js").Factory;
    hyperliquid: import("../types.js").Factory;
    kraken: import("../types.js").Factory;
    htx: import("../types.js").Factory;
    binance: import("../types.js").Factory;
    bybit: import("../types.js").Factory;
    okx: import("../types.js").Factory;
    bitget: import("../types.js").Factory;
};
export interface Target {
    exchange: Exchange;
    market: Market;
    base: string;
}
export declare function validateTarget(t: Target): void;
export declare const disclosure = "Hyperliquid SDK disclosure: @siebly/hyperliquid-api sets referral code SIEBLY and can approve a 0.1% builder fee with the main wallet.";
export declare function credentials(t: Target): Credentials;
export declare function publicSnapshot(t: Target): Promise<import("../types.js").Snapshot>;
