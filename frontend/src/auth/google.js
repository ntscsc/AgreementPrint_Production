import { ensureBackendReady } from "../shared/backend-readiness.js";
import { authRequest, base, setCustomerSession } from "../customer/api.js";
let activeLogin;
let callbackTask, callbackQuery;
export function finishGoogleCallback(query) {
  if (!callbackTask || callbackQuery !== query) {
    callbackQuery = query;
    callbackTask = authRequest(`/auth/customer/google/callback?${query}`);
  }
  return callbackTask;
}
// The backend signs/validates OAuth state and binds it to its HttpOnly cookie.
// This bridge never creates identities, accepts tokens from URLs or bypasses that validation.
export function startGoogle({ onSuccess, onError, onFinish }) {
  if (activeLogin) return activeLogin;
  const popup = window.open(
    "about:blank",
    "nettimesystems-google-auth",
    "popup,width=520,height=700",
  );
  if (!popup) {
    onError(new Error("Allow popups to continue with Google."));
    onFinish();
    return () => {};
  }
  let timer,
    timeout,
    callbackOrigin,
    closed = false;
  const loading = new AbortController();
  const cleanup = () => {
    if (closed) return;
    closed = true;
    delete window.googleLoadingPopup;
    loading.abort();
    activeLogin = undefined;
    window.removeEventListener("pagehide", cleanup);
    clearInterval(timer);
    clearTimeout(timeout);
    window.removeEventListener("message", message);
    try {
      popup.close();
    } catch {
      /* The provider can close its own window. */
    }
    onFinish();
  };
  const accept = (data) => {
    if (!data?.accessToken || !data?.refreshToken) {
      onError(new Error("Google sign-in did not return a valid session."));
      cleanup();
      return;
    }
    setCustomerSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });
    onSuccess();
    cleanup();
  };
  const message = (event) => {
    if (closed) return;
    if (
      (event.origin !== window.location.origin &&
        event.origin !== callbackOrigin) ||
      event.source !== popup ||
      event.data?.type !== "nts:google-complete"
    )
      return;
    if (event.data.error) onError(new Error(event.data.error));
    else accept(event.data.session);
    cleanup();
  };
  window.googleLoadingPopup = popup;
  activeLogin = cleanup;
  window.addEventListener("pagehide", cleanup);
  timer = setInterval(() => {
    if (popup.closed) cleanup();
  }, 400);
  void (async () => {
    try {
      await ensureBackendReady(false, false, loading.signal);
      if (closed || popup.closed) return cleanup();
      // Navigate the popup itself so the nonce cookie is set first-party.
      // No cross-site fetch or third-party cookie access is needed to start OAuth.
      let start = new URL(
        `${base}/auth/customer/google?redirect=true`,
        window.location.origin,
      );
      // A same-origin development proxy can use a callback on another port.
      // Discover that configured origin through the proxy, never cross-site AJAX.
      if (start.origin === window.location.origin) {
        const { authorizationUrl } = await authRequest("/auth/customer/google");
        if (closed) return;
        const authorization = new URL(authorizationUrl);
        const redirect = new URL(authorization.searchParams.get("redirect_uri"));
        if (authorization.protocol !== "https:" || authorization.hostname !== "accounts.google.com" ||
            redirect.pathname !== `${start.pathname}/callback`)
          throw new Error("The Google callback address is not configured safely.");
        start = new URL(redirect.href);
        start.pathname = start.pathname.replace(/\/callback$/, "");
        start.search = "?redirect=true";
        start.hash = "";
      }
      const localHttp = start.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(start.hostname);
      if ((start.protocol !== "https:" && !localHttp) || start.username || start.password)
        throw new Error("The Google sign-in address is not configured safely.");
      callbackOrigin = start.origin;
      window.addEventListener("message", message);
      delete window.googleLoadingPopup;
      popup.location.replace(start.href);
      clearInterval(timer);
      timer = setInterval(() => {
        try {
          if (popup.closed) {
            onError(new Error("Google sign-in was closed before completion."));
            cleanup();
            return;
          }
          if (popup.location.origin !== window.location.origin) return;
          if (
            popup.location.pathname.endsWith(
              "/auth/customer/google/callback",
            ) &&
            popup.location.pathname.startsWith("/api/")
          ) {
            const text = popup.document.body?.innerText;
            if (!text) return;
            let result;
            try {
              result = JSON.parse(text);
            } catch {
              return;
            }
            if (result.success) accept(result.data);
            else {
              onError(
                new Error(
                  result.message || "Google sign-in could not be completed.",
                ),
              );
              cleanup();
            }
          }
        } catch {
          /* Provider pages remain cross-origin until their callback. */
        }
      }, 400);
      // The backend's OAuth state expires after 600 seconds.
      timeout = setTimeout(() => {
        onError(new Error("Google sign-in expired. Please try again."));
        cleanup();
      }, 600000);
    } catch (error) {
      if (closed) return;
      onError(error);
      cleanup();
    }
  })();
  return cleanup;
}
