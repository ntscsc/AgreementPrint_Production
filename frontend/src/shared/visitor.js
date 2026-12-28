import { base } from "../customer/api.js";
import { randomUuid } from "./random-uuid.js";

export function trackVisit(path) {
  if (!(path === "/" || /^\/customer(?:\/|$)/.test(path))) return;
  // Serialize first-use storage initialization across same-origin tabs.
  if (navigator.locks) {
    void navigator.locks.request("visitor-count", () => sendVisit(path)).catch(() => {});
  } else {
    sendVisit(path);
  }
}

function sendVisit(path) {
  if (document.hidden) return;
  try {
    const key = "agreementprint.anonymous-visitor";
    let visitorId = localStorage.getItem(key);
    if (!/^[0-9a-f-]{36}$/i.test(visitorId || "")) {
      visitorId = randomUuid();
      localStorage.setItem(key, visitorId);
    }
    const stamp = key + ".last";
    const now = Date.now();
    const last = Number(localStorage.getItem(stamp));
    if (now >= last && now - last < 60000 &&
        Math.floor((now + 19800000) / 86400000) === Math.floor((last + 19800000) / 86400000)) return;
    localStorage.setItem(stamp, String(now));
    // No auth tokens/cookies, customer data or query parameters are sent.
    void fetch(`${base}/analytics/visit`, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId, path: path === "/" ? "/" : "/customer" }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  } catch {
    // Disabled storage, unsupported APIs and analytics outages cannot block browsing.
  }
}
