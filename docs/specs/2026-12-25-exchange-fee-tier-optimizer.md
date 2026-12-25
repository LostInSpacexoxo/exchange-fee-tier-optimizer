# Exchange fee tier optimizer v0.1.0

## Goal

Ship an MIT-licensed Node 20+ ESM CLI and typed library that compares visible liquidity and fee tiers across ten venues and executes a bounded post-only-first strategy. Execution defaults to simulation.

## Decisions

- Normalize prices to quote per base and levels, lots and fills to base units. Keep contract conversion in venue adapters. Treat supported USD and stablecoin quotes at par for comparison.
- Use installed SDKs for public and authenticated requests, preserving their attribution. Use finite decimal arithmetic for order rounding. Report insufficient depth explicitly.
- Serialize each execution with a private append-only journal and exclusive sibling lock. Persist intent before network submission. Fail closed on ambiguous submissions or cancellation, and account for fills before replacing an order.
- Require explicit live confirmation and credentials. Enforce spread, chase, size, depth and account open-order limits before sending orders.

## Acceptance and tests

Cover spot and linear perpetual normalization and signed SDK requests on loopback for all ten venues, including referral behavior. Test model assumptions, rounding, safety limits, journal recovery, lock exclusion and owned-only cancellation. Ship compiled executable and declarations, verify the packed install with scripts disabled, and document commands, credentials and risks. Provide an opt-in public-data smoke test. During development use only offline exchange fixtures in accordance with the production restriction.

The comparator exposes standard and first VIP presets, accepts per-market overrides and models the approved Hyperliquid builder fee on applicable sides. An end-to-end loopback test also drives the gated public-data script through the compiled CLI.
