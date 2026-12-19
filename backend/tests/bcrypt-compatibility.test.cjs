const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');

// Public bcrypt 5.1.1 test vector, not an application account credential:
// https://github.com/kelektiv/node.bcrypt.js/blob/v5.1.1/test/async.test.js
const password = 'envy1362987212538';
const legacyHash = '$2a$10$XOPbrlUPQdwdJUpSrIF6X.LbE14qsMmKGhM1A8W9iqaG3vv1BD7WC';

test('bcrypt 6 accepts the published bcrypt 5.1.1 hash', async () => {
  assert.equal(await bcrypt.compare(password, legacyHash), true);
});

test('legacy hash still rejects an incorrect password', async () => {
  assert.equal(await bcrypt.compare('incorrect-synthetic-password', legacyHash), false);
});

test('hashing with the legacy salt produces the same stored hash', async () => {
  assert.equal(await bcrypt.hash(password, legacyHash.slice(0, 29)), legacyHash);
});
