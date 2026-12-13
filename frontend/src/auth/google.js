import { authRequest, base, setCustomerSession } from "../customer/api.js";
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
  const cleanup = () => {
    if (closed) return;
    closed = true;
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
  void (async () => {
    try {
      const { authorizationUrl } = await authRequest("/auth/customer/google");
      if (closed) return;
      const url = new URL(authorizationUrl);
      if (url.protocol !== "https:" || url.hostname !== "accounts.google.com")
        throw new Error("The Google authorization address is invalid.");
      const redirect = new URL(url.searchParams.get("redirect_uri"));
      const callbackPath = new URL(
        `${base}/auth/customer/google/callback`,
        window.location.origin,
      ).pathname;
      const localHttp =
        redirect.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(redirect.hostname);
      if (
        redirect.pathname !== callbackPath ||
        (redirect.protocol !== "https:" && !localHttp)
      )
        throw new Error(
          "The Google callback address is not configured safely.",
        );
      callbackOrigin = redirect.origin;
      window.addEventListener("message", message);
      popup.location.replace(authorizationUrl);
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
