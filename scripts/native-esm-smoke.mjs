import assert from "node:assert/strict";

const api = await import("../dist/index.js");

for (const symbol of [
  "MajikKeyClient",
  "MajikKeyManager",
  "MajikKeyClientStateManager",
]) {
  assert.equal(
    typeof api[symbol],
    "function",
    `Native Node ESM import is missing the ${symbol} export.`,
  );
}

console.log("Native Node ESM package-root import passed.");
