const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup(base = 'https://agreementprint-backend.onrender.com/api/v1', blocked = false) {
  const listeners = new Map(), intervals = new Map(), timeouts = new Map();
  const calls = { sessions: [], errors: [], success: 0, finish: 0, ajax: 0 };
  const popup = { closed: false, close() { this.closed = true; }, location: {
    replace(url) { assert.ok(listeners.has('message')); calls.url = url; },
  } };
  let id = 0;
  const source = fs.readFileSync(path.join(__dirname, '../src/auth/google.js'), 'utf8')
    .replace(/^(?:[\s\uFEFF]*import[^;]*;\s*)+/, '').replace(/export function /g, 'function ');
  const context = {
    URL, Error, AbortController, base, ensureBackendReady: async () => {},
    authRequest: async () => {
      calls.ajax++;
      assert.ok(base.startsWith('/'), 'cross-site AJAX is forbidden');
      return { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=http%3A%2F%2Flocalhost%3A5000%2Fapi%2Fv1%2Fauth%2Fcustomer%2Fgoogle%2Fcallback' };
    },
    setCustomerSession: session => calls.sessions.push(session),
    window: { location: { origin: base.startsWith('/') ? 'http://localhost:3000' : 'https://agreementprint.pages.dev' },
      open: () => blocked ? null : popup,
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: name => listeners.delete(name) },
    setInterval: fn => { intervals.set(++id, fn); return id; },
    setTimeout: fn => { timeouts.set(++id, fn); return id; },
    clearInterval: key => intervals.delete(key), clearTimeout: key => timeouts.delete(key),
  };
  vm.runInNewContext(source + '\nglobalThis.start = startGoogle;', context);
  const cleanup = context.start({ onSuccess: () => calls.success++, onFinish: () => calls.finish++, onError: e => calls.errors.push(e.message) });
  return { calls, popup, listeners, intervals, timeouts, cleanup };
}
test('production starts with top-level backend popup navigation and no AJAX', async () => {
  const s = setup();
  await new Promise(setImmediate);
  assert.equal(s.calls.url, 'https://agreementprint-backend.onrender.com/api/v1/auth/customer/google?redirect=true');
  assert.equal(s.calls.ajax, 0);
  s.cleanup();
});
test('localhost proxy discovers the canonical callback port using only same-origin AJAX', async () => {
  const s = setup('/api/v1');
  await new Promise(setImmediate);
  assert.equal(s.calls.url, 'http://localhost:5000/api/v1/auth/customer/google?redirect=true');
  assert.equal(s.calls.ajax, 1);
  s.listeners.get('message')({ origin: 'http://localhost:5000', source: s.popup,
    data: { type: 'nts:google-complete', session: { accessToken: 'synthetic', refreshToken: 'synthetic-refresh' } } });
  assert.equal(s.calls.success, 1);
  s.cleanup();
});
test('messages require an approved origin and the exact popup source', async () => {
  const s = setup();
  await new Promise(setImmediate);
  const message = s.listeners.get("message");
  const data = { type: 'nts:google-complete', session: { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' } };
  message({ origin: 'https://evil.example', source: s.popup, data });
  message({ origin: 'https://agreementprint-backend.onrender.com', source: {}, data });
  assert.equal(s.calls.sessions.length, 0);
  message({ origin: 'https://agreementprint-backend.onrender.com', source: s.popup, data });
  assert.equal(s.calls.sessions.length, 1);
  assert.equal(s.calls.success, 1);
  assert.equal(s.calls.finish, 1);
  assert.equal(s.listeners.size + s.intervals.size + s.timeouts.size, 0);
  assert.ok(!s.calls.url.includes('synthetic-access'));
  message({ origin: 'https://agreementprint-backend.onrender.com', source: s.popup, data });
  assert.equal(s.calls.sessions.length, 1);
});
test('blocked popups, unsafe API URLs, missing tokens and expiry fail closed', async () => {
  assert.equal(setup(undefined, true).calls.errors.length, 1);
  const unsafe = setup('http://insecure.example/api/v1');
  await new Promise(setImmediate);
  assert.equal(unsafe.calls.errors.length, 1);
  const invalid = setup();
  await new Promise(setImmediate);
  invalid.listeners.get('message')({ origin: 'https://agreementprint-backend.onrender.com', source: invalid.popup, data: { type: 'nts:google-complete', session: {} } });
  assert.equal(invalid.calls.sessions.length, 0);
  assert.equal(invalid.calls.errors.length, 1);
  const expired = setup();
  await new Promise(setImmediate);
  [...expired.timeouts.values()][0]();
  assert.equal(expired.calls.errors.length, 1);
  assert.equal(expired.calls.finish, 1);
});
