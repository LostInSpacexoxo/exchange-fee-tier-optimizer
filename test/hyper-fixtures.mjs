const perpMeta = { universe: [{ name: "ETH", szDecimals: 2 }] };
const spotMeta = {
  tokens: [
    { name: "USDC", index: 0, szDecimals: 2 },
    { name: "UETH", index: 1, szDecimals: 2 },
  ],
  universe: [{ name: "@3", index: 3, tokens: [1, 0] }],
};
export { spotMeta, perpMeta };
