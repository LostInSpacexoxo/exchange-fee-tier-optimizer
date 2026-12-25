import { compare, settings, } from "./model.js";
import { exchanges, check, InputError, } from "./types.js";
import { publicSnapshot, validateTarget } from "./venues/index.js";
export async function compareFees(options) {
    const { base, market, tier = "standard", fees = {}, overrides = {}, } = options;
    const names = [...new Set(options.exchanges ?? exchanges)], s = settings(options.settings);
    check(names.length, "Select at least one exchange");
    check(tier === "standard" || tier === "vip1", "Choose --tier standard or vip1");
    names.forEach((exchange) => validateTarget({ exchange, market, base }));
    const results = await Promise.all(names.map(async (exchange) => {
        try {
            const b = await publicSnapshot({ exchange, market, base });
            return {
                rows: compare(exchange, market, b, s, { ...overrides[exchange]?.[market], ...fees }, tier),
            };
        }
        catch (e) {
            return {
                error: {
                    exchange,
                    reason: e instanceof InputError
                        ? e.message
                        : "Public market data unavailable",
                },
            };
        }
    }));
    return {
        base,
        market,
        ranked: results
            .flatMap((x) => x.rows ?? [])
            .sort((a, b) => (a.costBps ?? Infinity) - (b.costBps ?? Infinity)),
        errors: results.flatMap((x) => (x.error ? [x.error] : [])),
    };
}
