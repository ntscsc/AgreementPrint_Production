let task, foreground, readyUntil = 0;
let state = { loading: false, error: null };
const listeners = new Set();
export const subscribeReadiness = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const readinessSnapshot = () => state;
const publish = (next) => { state = next; listeners.forEach((listener) => listener()); };
const base = () => (import.meta.env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let popupWait = null;
export function ensureBackendReady(force = false, background = false, popup = null) {
  if (popup && (task || Date.now() >= readyUntil)) {
    popupWait = popup;
    popup.addEventListener("abort", () => {
      if (popupWait !== popup) return;
      popupWait = null;
      if (!foreground && state.loading) dismissReadiness();
    }, { once: true });
    publish({ loading: true, error: null });
  }
  if (task) {
    if (!background && !popup) foreground = true;
    return task;
  }
  if (!force && Date.now() < readyUntil) return Promise.resolve();
  foreground = !background && !popup;
  task = (async () => {
    const show = setInterval(() => {
      if (!foreground || state.loading) return;
      publish({ loading: true, error: null });
    }, 500);
    let backoff = 1500;
    const deadline = Date.now() + 180000;
    try {
      while (Date.now() < deadline) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Math.min(12000, deadline - Date.now()));
        try {
          const response = await fetch(base() + "/health/ready", { signal: controller.signal, cache: "no-store" });
          if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
            const result = await response.json();
            if (result.success && result.data?.database?.connected) {
              readyUntil = Date.now() + 30000;
              publish({ loading: false, error: null });
              return;
            }
          }
        } catch { /* A sleeping instance may not accept connections yet. */ }
        finally { clearTimeout(timeout); }
        await delay(Math.min(backoff, Math.max(0, deadline - Date.now())));
        backoff = Math.min(5000, backoff * 1.5);
      }
      throw new Error("We're taking a little longer than usual. Please try again.");
    } catch (error) {
      if (foreground || popupWait) publish({ loading: false, error: error.message });
      throw error;
    } finally { clearInterval(show); }
  })().finally(() => { task = null; foreground = false; popupWait = null; });
  return task;
}
export function dismissReadiness() { publish({ loading: false, error: null }); }
export async function backendFetch(url, options = {}) {
  const background = !options.method || ["GET", "HEAD"].includes(options.method);
  await ensureBackendReady(false, background);
  options.signal?.throwIfAborted();
  let response;
  try { response = await fetch(url, options); }
  catch (error) {
    if (options.signal?.aborted) throw error;
    readyUntil = 0;
    await ensureBackendReady(true, background);
    options.signal?.throwIfAborted();
    if (!options.method || ["GET", "HEAD"].includes(options.method))
      return fetch(url, options);
    throw new Error("The connection was interrupted. Check the operation status before trying again.");
  }
  if ([502, 503, 504].includes(response.status) ||
      response.headers.get("content-type")?.includes("text/html")) {
    readyUntil = 0;
    await ensureBackendReady(true, background);
    options.signal?.throwIfAborted();
    if (!options.method || ["GET", "HEAD"].includes(options.method))
      return fetch(url, options);
    throw new Error("The service restarted during the operation. Check its status before trying again.");
  }
  return response;
}
