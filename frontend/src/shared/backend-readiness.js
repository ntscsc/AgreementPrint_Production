let task, readyUntil = 0;
let state = { loading: false, error: null };
const listeners = new Set();
export const subscribeReadiness = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const readinessSnapshot = () => state;
const publish = (next) => { state = next; listeners.forEach((listener) => listener()); };
const base = () => (import.meta.env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function ensureBackendReady(force = false) {
  if (task) return task;
  if (!force && Date.now() < readyUntil) return Promise.resolve();
  task = (async () => {
    const show = setTimeout(() => publish({ loading: true, error: null }), 450);
    const deadline = Date.now() + 65000;
    try {
      while (Date.now() < deadline) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Math.min(6000, deadline - Date.now()));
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
        await delay(Math.min(1500, Math.max(0, deadline - Date.now())));
      }
      throw new Error("The service is taking longer than expected to start. Please retry.");
    } catch (error) {
      publish({ loading: false, error: error.message });
      throw error;
    } finally { clearTimeout(show); }
  })().finally(() => { task = null; });
  return task;
}
export function dismissReadiness() { publish({ loading: false, error: null }); }
export async function backendFetch(url, options = {}) {
  await ensureBackendReady();
  options.signal?.throwIfAborted();
  let response;
  try { response = await fetch(url, options); }
  catch (error) {
    if (options.signal?.aborted) throw error;
    readyUntil = 0;
    await ensureBackendReady(true);
    options.signal?.throwIfAborted();
    if (!options.method || ["GET", "HEAD"].includes(options.method))
      return fetch(url, options);
    throw new Error("The connection was interrupted. Check the operation status before trying again.");
  }
  if ([502, 503, 504].includes(response.status) ||
      response.headers.get("content-type")?.includes("text/html")) {
    readyUntil = 0;
    await ensureBackendReady(true);
    options.signal?.throwIfAborted();
    if (!options.method || ["GET", "HEAD"].includes(options.method))
      return fetch(url, options);
    throw new Error("The service restarted during the operation. Check its status before trying again.");
  }
  return response;
}
