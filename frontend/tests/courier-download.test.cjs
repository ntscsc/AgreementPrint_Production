const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
function harness(response) {
  const source = fs
    .readFileSync(path.join(__dirname, "../src/admin/api.js"), "utf8")
    .replace(/^(?:\s*import[^\n]*\n)+/, "")
    .replaceAll("export ", "");
  class ApiError extends Error {
    constructor(message, status, fields = {}, code) {
      super(message);
      Object.assign(this, { status, fields, code });
    }
  }
  const calls = [];
  const context = vm.createContext({
      backendFetch: (...args) => context.fetch(...args),
    base: "/api/v1",
    ApiError,
    sessionStorage: {
      getItem: () => JSON.stringify({ accessToken: "admin-token" }),
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      return response;
    },
  });
  vm.runInContext(source + "\nthis.client=adminRequest;", context);
  return { request: context.client, calls };
}
test("courier download includes authentication and returns binary PDF", async () => {
  const h = harness(
    new Response("%PDF-1.7\n%%EOF", {
      headers: { "Content-Type": "application/pdf" },
    }),
  );
  const blob = await h.request("/admin/orders/order-id/courier-label", {
    binary: true,
  });
  assert.equal(h.calls[0].options.headers.Authorization, "Bearer admin-token");
  assert.equal((await blob.text()).slice(0, 5), "%PDF-");
});
test("JSON errors and misleading success responses never become downloaded PDFs", async () => {
  for (const response of [
    new Response(
      JSON.stringify({
        success: false,
        message: "Missing sender contact",
        error: { code: "INCOMPLETE_COURIER_ADDRESS" },
      }),
      { status: 409, headers: { "Content-Type": "application/json" } },
    ),
    new Response('{"success":true}', {
      headers: { "Content-Type": "application/json" },
    }),
    new Response("invalid pdf", {
      headers: { "Content-Type": "application/pdf" },
    }),
  ]) {
    const h = harness(response);
    await assert.rejects(
      h.request("/admin/orders/order-id/courier-label", { binary: true }),
    );
  }
});

test("existing admin document binary downloads retain their original content type", async () => {
  const h = harness(
    new Response("original document", {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      },
    }),
  );
  const blob = await h.request(
    "/admin/documents/document-id/download?inline=true",
    { binary: true },
  );
  assert.equal(await blob.text(), "original document");
});
