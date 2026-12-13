const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
let randomUuid;
test.before(async () => ({ randomUuid } = await import("../src/shared/random-uuid.js")));
test("uses native secure UUID generation where supported", () => {
  assert.equal(randomUuid({ randomUUID: () => "native-secure-uuid" }), "native-secure-uuid");
});
test("LAN fallback generates distinct valid v4 UUIDs using cryptographic randomness", () => {
  const provider = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };
  const values = Array.from({ length: 100 }, () => randomUuid(provider));
  assert(values.every(value => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)));
  assert.equal(new Set(values).size, 100);
});
test("does not fall back to predictable identifiers without secure randomness", () => {
  assert.throws(() => randomUuid({}), /Secure browser randomness is unavailable/);
});
