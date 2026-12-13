const { test } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { freePort, ready, configuration } = require("./dev.cjs");
test("combined startup rejects occupied ports without stopping existing services", async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    await assert.rejects(freePort(server.address().port), /Stop the existing/);
    assert.ok(server.listening);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
test("combined startup reports backend failure immediately", async () => {
  await assert.rejects(
    ready("http://127.0.0.1:1", () => false),
    /Backend exited/,
  );
});
test("combined startup does not declare backend ready without a successful readiness response", async () => {
  await assert.rejects(
    ready("http://127.0.0.1:1", () => true, 1),
    /readiness timed out/,
  );
});
test("configuration preserves the independent backend port and rejects frontend conflicts", () => {
  assert.equal(configuration({ PORT: "5000" }).port, 5000);
  assert.equal(configuration({ PORT: "5051" }).port, 5051);
  for (const PORT of ["3000", "bad", "0", "65536"])
    assert.throws(() => configuration({ PORT }), /PORT/);
});
const { EventEmitter } = require("node:events");
const { stopTree } = require("./dev.cjs");
test("process cleanup reports permission failures instead of hiding them", async () => {
  if (process.platform !== "win32") return;
  const terminate = () => {
    const child = new EventEmitter();
    process.nextTick(() => child.emit("exit", 1));
    return child;
  };
  await assert.rejects(
    stopTree({ pid: 12345 }, terminate),
    /Could not stop process tree/,
  );
});
