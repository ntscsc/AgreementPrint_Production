const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/commerce/payment.js'), 'utf8')
  .replace(/^\s*import[^\n]*\n/, '').replace('export async function payOrder', 'async function payOrder');
function harness(status = 'COMPLETED') {
  const calls = []; let options, failed, script, timer, gateway;
  const checkout = { keyId: 'rzp_test_unit', razorpayOrderId: 'order_unit', amount: 35000, currency: 'INR' };
  const request = async (url, data) => {
    calls.push({ url, ...data });
    if (url.endsWith('/order')) return { checkout };
    if (url.endsWith('/verify')) return { payment: { status } };
    return { payment: { status: 'PENDING' } };
  };
  class Razorpay {
    constructor(value) { options = value; gateway = this; }
    on(name, callback) { failed = callback; }
    open() {}
    close() { options.modal.ondismiss(); }
  }
  const context = vm.createContext({ request, window: { Razorpay },
    document: { createElement: () => script = { remove() {} }, head: { append() {} } },
    setTimeout: callback => { timer = callback; return 1; }, clearTimeout() {}, Error });
  vm.runInContext(source + '\nthis.payOrder = payOrder;', context);
  return { context, calls, get options() { return options; }, get failed() { return failed; },
    get script() { return script; }, get timer() { return timer; }, get gateway() { return gateway; } };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
const payload = { razorpay_order_id: 'order_unit', razorpay_payment_id: 'pay_unit', razorpay_signature: 'a'.repeat(64) };
test('Checkout uses only backend amount/order and sends success for backend verification', async () => {
  const h = harness(); const promise = h.context.payOrder('internal_order', {}); await flush();
  assert.equal(h.options.order_id, 'order_unit'); assert.equal(h.options.amount, 35000);
  assert.equal(JSON.stringify(h.calls[0].body), JSON.stringify({ orderId: 'internal_order' }));
  await h.options.handler(payload); assert.equal((await promise).status, 'COMPLETED');
  assert.equal(h.calls[1].url, '/payments/razorpay/verify');
  assert.equal(h.calls[1].body.razorpayPaymentId, 'pay_unit');
  assert.equal('keySecret' in h.options, false);
});
test('authorized backend result remains processing', async () => {
  const h = harness('PROCESSING'); const promise = h.context.payOrder('internal_order'); await flush();
  await h.options.handler(payload); assert.equal((await promise).status, 'PENDING');
});
test('dismissal resolves cancellation and reports it without any verification', async () => {
  const h = harness(); const promise = h.context.payOrder('internal_order'); await flush();
  h.options.modal.ondismiss(); assert.equal((await promise).status, 'DISMISSED');
  assert.equal(h.calls[1].body.code, 'CHECKOUT_DISMISSED');
  assert.equal(h.calls.some(c => c.url.endsWith('/verify')), false);
});
test('browser failure remains pending even if close triggers dismissal', async () => {
  const h = harness(); const promise = h.context.payOrder('internal_order'); await flush();
  await h.failed({ error: { code: 'PAYMENT_FAILED', description: 'Test failure' } });
  assert.equal((await promise).status, 'PENDING'); assert.equal(h.calls.length, 1);
});
test('a substituted Checkout order is rejected before verification', async () => {
  const h = harness(); const promise = h.context.payOrder('internal_order');
  const rejected = assert.rejects(promise, /did not match/); await flush();
  await h.options.handler({ ...payload, razorpay_order_id: 'order_other' }); await rejected;
  assert.equal(h.calls.length, 1);
});
test('script load errors are surfaced and the loader can retry', async () => {
  const h = harness(); delete h.context.window.Razorpay;
  const promise = h.context.payOrder('internal_order'); const rejected = assert.rejects(promise, /Could not load/);
  await flush(); h.script.onerror(); await rejected;
  const retry = h.context.payOrder('internal_order'); const retryRejected = assert.rejects(retry, /Could not load/);
  await flush(); h.timer(); await retryRejected;
});

test('lost verification response cannot be displayed as a declined payment', async () => {
  const h = harness();
  const checkout = h.context.payOrder('internal_order');
  await flush();
  h.context.request = async () => { throw new Error('offline'); };
  await h.options.handler(payload);
  assert.equal((await checkout).status, 'PENDING');
});

test('an earlier webhook can settle checkout even when no browser callback arrives', async () => {
  const h = harness();
  const result = h.context.payOrder('owned_order');
  await flush();
  h.context.request = async path => {
    assert.equal(path, '/orders/owned_order');
    return { order: { paidAt: '2026-12-25T13:08:00Z' } };
  };
  await h.timer();
  assert.equal((await result).status, 'COMPLETED');
  assert.equal(h.calls.length, 1);
});

test('an interrupted callback blocks a second checkout for the same order in this tab', async () => {
  const h = harness();
  const storage = new Map();
  h.context.window.sessionStorage = {
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  };
  const first = h.context.payOrder('owned_order');
  await flush();
  await h.failed({});
  assert.equal((await first).status, 'PENDING');
  assert.equal((await h.context.payOrder('owned_order')).status, 'PENDING');
  assert.equal(h.calls.length, 1);
});
