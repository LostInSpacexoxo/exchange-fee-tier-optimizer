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
];
export class InputError extends Error {
}
export function check(value, message) {
    if (!value)
        throw new InputError(message);
}
export function num(value, min = 0) {
    check((typeof value === "number" ||
        (typeof value === "string" && value.trim() !== "")) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= min, "Invalid numeric data");
    return Number(value);
}
export const positive = (value) => num(value, Number.MIN_VALUE);
export const unit = (places) => new Decimal(10).pow(-num(places)).toNumber();
export function instrument(symbol, tick, step, min, notional, contract = 1) {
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
export function book(r, bids, asks) {
    function levels(rows, sign) {
        return rows
            .map((row) => {
            const [price, size] = "px" in row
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
    const b = levels(bids, -1), a = levels(asks, 1);
    check(b.length && a.length && b[0][0] < a[0][0], "Empty or crossed book");
    return { ...r, bids: b, asks: a };
}
export function state(status, filled, terminal, active) {
    check(terminal.includes(status) || active.includes(status), "Unrecognized order status");
    return { terminal: terminal.includes(status), filled: num(filled) };
}
