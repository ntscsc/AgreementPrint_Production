import { base } from "../customer/api.js";
import { randomUuid } from "./random-uuid.js";

export function trackVisit(path) {
  if (!(path === "/" || /^\/customer(?:\/|$)/.test(path))) return;
  try {
    const key = "agreementprint.anonymous-visitor";
    let visitorId = localStorage.getItem(key);
    if (!/^[0-9a-f-]{36}$/i.test(visitorId || "")) {
      visitorId = randomUuid();
      localStorage.setItem(key, visitorId);
    }
    // No auth tokens/cookies, customer data or query parameters are sent.
    void fetch(`${base}/analytics/visit`, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId, path }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  } catch {
    // Disabled storage, unsupported APIs and analytics outages cannot block browsing.
  }
}
