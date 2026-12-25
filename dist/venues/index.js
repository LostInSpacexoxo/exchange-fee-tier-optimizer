import { gateio } from "./gateio.js";
import { kucoin } from "./kucoin.js";
import { coinbase } from "./coinbase.js";
import { hyperliquid } from "./hyperliquid.js";
import { kraken } from "./kraken.js";
import { htx } from "./htx.js";
import { binance } from "./binance.js";
import { bybit } from "./bybit.js";
import { okx } from "./okx.js";
import { bitget } from "./bitget.js";
import { check, exchanges, } from "../types.js";
export const factories = {
    gateio,
    kucoin,
    coinbase,
    hyperliquid,
    kraken,
    htx,
    binance,
    bybit,
    okx,
    bitget,
};
export function validateTarget(t) {
    check(exchanges.includes(t.exchange) &&
        ["spot", "perp"].includes(t.market) &&
        /^[A-Z0-9]{1,20}$/.test(t.base), "Invalid exchange, market or base symbol");
}
export const disclosure = "Hyperliquid SDK disclosure: @siebly/hyperliquid-api sets referral code SIEBLY and can approve a 0.1% builder fee with the main wallet.";
// Several SDKs install process-wide Axios tracing at import time.
const traceVariables = [
    "KUCOINTRACE",
    "CBTRACE",
    "GATETRACE",
    "HTXTRACE",
    "KRAKENTRACE",
    "BITGETTRACE",
    "BYBITTRACE",
];
const tracingAtImport = traceVariables.some((key) => process.env[key]);
export function credentials(t) {
    check(!tracingAtImport &&
        !traceVariables.some((key) => process.env[key]) &&
        !/\b(?:http|https|tls)\b/i.test(process.env.NODE_DEBUG ?? ""), "Disable HTTP tracing before live use");
    function get(key) {
        const name = t.exchange.toUpperCase() + "_" + key;
        const value = process.env[name];
        check(value, "Missing " + name);
        return value;
    }
    const auth = {
        apiKey: get("API_KEY"),
        apiSecret: get("API_SECRET"),
    };
    if (["kucoin", "okx", "bitget"].includes(t.exchange))
        auth.apiPass = get("API_PASSPHRASE");
    if (t.exchange === "htx" && t.market === "spot")
        auth.account = get("ACCOUNT_ID");
    if (t.exchange === "hyperliquid") {
        auth.privateKey = get("PRIVATE_KEY");
        auth.account = get("ACCOUNT_ID");
    }
    return auth;
}
export function publicSnapshot(t) {
    validateTarget(t);
    return factories[t.exchange](t.market, t.base, {}).snapshot();
}
