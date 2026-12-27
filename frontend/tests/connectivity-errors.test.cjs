const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function client(body, status) {
  const result = {};
  for (const kind of ["customer", "admin"]) {
    const source = fs
      .readFileSync(path.join(__dirname, `../src/${kind}/api.js`), "utf8")
      .replace(/^(?:\s*import[^\n]*\n)+/, "")
      .replaceAll("import.meta.env.VITE_API_BASE_URL", "undefined")
      .replaceAll("export ", "");
    class ApiError extends Error {
      constructor(message, status, fields = {}, code) {
        super(message);
        Object.assign(this, { status, fields, code });
      }
    }
    const context = vm.createContext({
      backendFetch: (...args) => context.fetch(...args),
      base: "/api/v1",
      ApiError,
      fetch: async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      Response,
      FormData,
      Blob,
      CustomEvent: class {},
      window: { dispatchEvent() {} },
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    });
    const invoke =
      kind === "customer"
        ? '()=>authRequest("/auth/customer/login",{method:"POST",body:{}})'
        : '()=>adminLogin("test@example.invalid","test-password")';
    vm.runInContext(source + "\nthis.invoke=" + invoke + ";", context);
    result[kind] = context.invoke;
  }
  return result;
}
for (const kind of ["customer", "admin"]) {
  for (const [code, text] of [
    ["BACKEND_UNAVAILABLE", "backend server"],
    ["DATABASE_UNAVAILABLE", "database service"],
    ["DATABASE_SCHEMA_NOT_READY", "being updated"],
  ])
    test(`${kind}: ${code} is distinguished without internal details`, async () => {
      await assert.rejects(
        client(
          {
            success: false,
            message: "private internal detail",
            error: { code },
          },
          503,
        )[kind](),
        (e) =>
          e.code === code &&
          e.message.includes(text) &&
          !e.message.includes("private"),
      );
    });
  test(`${kind}: invalid credentials remain an authentication error`, async () => {
    await assert.rejects(
      client(
        {
          success: false,
          message: "Invalid username or password",
          error: { code: "INVALID_CREDENTIALS" },
        },
        401,
      )[kind](),
      (e) => e.status === 401 && !e.message.includes("unavailable"),
    );
  });
  test(`${kind}: validation errors preserve field information`, async () => {
    await assert.rejects(
      client(
        {
          success: false,
          message: "Validation failed",
          error: {
            code: "VALIDATION_ERROR",
            details: [
              { field: "body.password", message: "Password is required" },
            ],
          },
        },
        400,
      )[kind](),
      (e) => e.fields.password === "Password is required",
    );
  });
}
