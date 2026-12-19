import { backendFetch } from "../shared/backend-readiness.js";
﻿import { base, ApiError } from "../customer/api.js";
const key = "nettimesystems.admin.session";
let memory, refreshing;
export function adminSession() {
  if (memory !== undefined) return memory;
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
export function setAdminSession(value, reason = "change") {
  memory = value;
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    /* Memory session remains available. */
  }
  window.dispatchEvent(
    new CustomEvent("admin:session", { detail: { reason } }),
  );
}
/** @param {string} path @param {import("../customer/api.js").RequestOptions} options @param {string | null} [token] */
async function raw(
  path,
  { method = "GET", body, signal, binary = false } = {},
  token,
) {
  let response;
  try {
    response = await backendFetch(`${base}${path}`, {
      method,
      signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError(
      "Could not reach the service. Check your connection and retry.",
      0,
    );
  }
  if (response.ok && binary) {
    // Other admin document endpoints can legitimately return non-PDF originals.
    if (!/^\/admin\/orders\/[^/]+\/courier-label(?:\?|$)/.test(path))
      return response.blob();
    if (
      !response.headers
        .get("Content-Type")
        ?.toLowerCase()
        .includes("application/pdf")
    )
      throw new ApiError(
        "The service did not return a PDF. Please retry.",
        response.status,
      );
    const blob = await response.blob();
    if ((await blob.slice(0, 5).text()) !== "%PDF-")
      throw new ApiError(
        "The PDF response is invalid. Please retry.",
        response.status,
      );
    return blob;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      "The service is temporarily unavailable.",
      response.status,
    );
  }
  if (!response.ok || !result.success) {
    const details = result.error?.details,
      issues = Array.isArray(details) ? details : details?.errors || [],
      fields = Object.fromEntries(
        issues
          .filter((i) => i.field)
          .map((i) => [i.field.replace(/^body\./, ""), i.message]),
      );
    const code = result.error?.code;
    const message =
      code === "BACKEND_UNAVAILABLE"
        ? "The backend server is unavailable. Please try again shortly."
        : code === "DATABASE_UNAVAILABLE"
          ? "The database service is temporarily unavailable. Please try again shortly."
          : code === "DATABASE_SCHEMA_NOT_READY"
            ? "The service is being updated. Please try again shortly."
            : response.status >= 500
              ? "The service is temporarily unavailable. Please retry."
              : code === "ADMIN_ACCOUNT_DISABLED"
                ? "This administrator account is disabled. Contact your IT administrator."
                : response.status === 403
                  ? "Administrator access is required for this operation."
                  : response.status === 401
                    ? path === "/auth/admin/login"
                      ? "Email or password is incorrect."
                      : "Your administrator session has expired. Sign in again."
                    : response.status === 404
                      ? "This record could not be found."
                      : response.status === 429
                        ? "Too many requests. Please wait and retry."
                        : Object.keys(fields).length
                          ? "Please correct the highlighted fields."
                          : result.message ||
                            "The operation could not be completed.";
    throw new ApiError(
      message,
      response.status,
      fields,
      code,
      Number(response.headers.get("Retry-After")) || 0,
    );
  }
  return result.data;
}
/** @param {string} path @param {import("../customer/api.js").RequestOptions} options */
export async function adminRequest(path, options = {}) {
  const session = adminSession();
  try {
    return await raw(path, options, session?.accessToken);
  } catch (error) {
    if (error.code === "ADMIN_ACCOUNT_DISABLED") {
      setAdminSession(null, "disabled");
      throw error;
    }
    if (error.status !== 401) throw error;
    if (!session?.refreshToken) {
      setAdminSession(null);
      throw error;
    }
    const latest = adminSession();
    if (latest?.accessToken && latest.accessToken !== session.accessToken) {
      try {
        return await raw(path, options, latest.accessToken);
      } catch (retryError) {
        if (
          (retryError.status === 401 ||
            retryError.code === "ADMIN_ACCOUNT_DISABLED") &&
          adminSession()?.accessToken === latest.accessToken
        )
          setAdminSession(null, "disabled");
        throw retryError;
      }
    }
    if (!refreshing)
      refreshing = raw("/auth/admin/refresh", {
        method: "POST",
        body: { refreshToken: session.refreshToken },
      })
        .then((tokens) => {
          if (adminSession()?.refreshToken !== session.refreshToken)
            throw new ApiError(
              "The administrator session changed. Sign in again.",
              401,
            );
          setAdminSession(tokens, "refresh");
          return tokens;
        })
        .catch((e) => {
          if (adminSession()?.refreshToken === session.refreshToken)
            setAdminSession(null);
          throw e;
        })
        .finally(() => {
          refreshing = null;
        });
    const tokens = await refreshing;
    try {
      return await raw(path, options, tokens.accessToken);
    } catch (e) {
      if (e.status === 401) setAdminSession(null);
      throw e;
    }
  }
}
export async function adminLogin(email, password) {
  const result = await raw("/auth/admin/login", {
    method: "POST",
    body: { email, password },
  });
  setAdminSession({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
  });
  return result.admin;
}
export async function adminLogout() {
  const session = adminSession();
  setAdminSession(null);
  if (session?.refreshToken)
    await raw("/auth/admin/logout", {
      method: "POST",
      body: { refreshToken: session.refreshToken },
    });
}
