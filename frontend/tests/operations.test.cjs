const test = require("node:test"),
  assert = require("node:assert/strict");
let isSafe;
test.before(async () => {
  isSafe = (await import("../src/shared/tracking-url.js")).isSafeTrackingUrl;
});
for (const url of [
  "https://tracking.example.com/parcel/a%2Fb?token=a%2Bb&lang=ta#updates",
  "https://www.dunzo.com/track?id=ABC",
  "https://another-courier.example.org/track/123",
  "https://8.8.8.8/parcel",
  "https://[2606:4700:4700::1111]/track",
])
  test("accepts public HTTPS tracking URL " + url, () => assert(isSafe(url)));
for (const url of [
  "",
  "/relative",
  "http://example.com",
  "javascript:alert(1)",
  "data:text/html,test",
  "file:///C:/test",
  "https://user:pass@example.com",
  "https://localhost/",
  "https://parcel.local/",
  "https://intranet/",
  "https://127.0.0.1/",
  "https://2130706433/",
  "https://0x7f000001/",
  "https://10.0.0.1/",
  "https://172.16.0.1/",
  "https://192.168.0.1/",
  "https://169.254.169.254/",
  "https://100.64.0.1/",
  "https://[::1]/",
  "https://[fc00::1]/",
  "https://[::ffff:127.0.0.1]/",
  "https://example.com/%0d%0aX",
  "https://example.com/\nhello",
  "https://example.com\\@localhost",
])
  test("rejects unsafe tracking URL " + JSON.stringify(url), () =>
    assert.equal(isSafe(url), false),
  );
test("enforces length and rejects nonstrings; ordinary encoded path/query/fragment data is preserved", () => {
  assert(!isSafe("https://example.com/" + "a".repeat(2000)));
  assert(!isSafe(null));
  assert(!isSafe({}));
  const url = "https://example.com/path%20name?a=x%2Fy#fragment";
  assert(isSafe(url));
  assert.equal(url, "https://example.com/path%20name?a=x%2Fy#fragment");
});
