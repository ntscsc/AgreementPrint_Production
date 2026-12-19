import { backendFetch } from "../shared/backend-readiness.js";
﻿// Customer credentials are tab-scoped, matching the established application strategy.
const accessKey = "nettimesystems.customer.accessToken";
const refreshKey = "nettimesystems.customer.refreshToken";
let access, refresh, refreshing;
export function getAccessToken() {
  if (access !== undefined) return access;
  try {
    return sessionStorage.getItem(accessKey);
  } catch {
    return null;
  }
}
export function getCustomerSession() {
  let stored;
  try {
    stored = sessionStorage.getItem(refreshKey);
  } catch {
    stored = null;
  }
  return {
    accessToken: getAccessToken(),
    refreshToken: refresh === undefined ? stored : refresh,
  };
}
export function setCustomerSession(value, reason = "change") {
  access = typeof value === "string" ? value : value?.accessToken || null;
  refresh = typeof value === "object" ? value?.refreshToken || null : null;
  try {
    if (access) sessionStorage.setItem(accessKey, access);
    else sessionStorage.removeItem(accessKey);
    if (refresh) sessionStorage.setItem(refreshKey, refresh);
    else sessionStorage.removeItem(refreshKey);
  } catch {
    /* In-memory sessions still work. */
  }
  window.dispatchEvent(
    new CustomEvent("customer:session", { detail: { reason } }),
  );
}
export class ApiError extends Error {
  constructor(message, status, fields = {}, code, retryAfter = 0) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
export const base = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(
  /\/$/,
  "",
);
/**
 * @typedef {{method?: string, body?: any, signal?: AbortSignal, binary?: boolean}} RequestOptions
 * @param {string} path
 * @param {RequestOptions} options
 * @param {string | null} [accessToken]
 */
async function raw(
  path,
  { method = "GET", body, signal, binary = false } = {},
  accessToken,
) {
  const multipart = body instanceof FormData;
  let response;
  try {
    response = await backendFetch(`${base}${path}`, {
      method,
      signal,
      credentials: "include",
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(body !== undefined && !multipart
          ? { "Content-Type": "application/json" }
          : {}),
      },
      ...(body !== undefined
        ? { body: multipart ? body : JSON.stringify(body) }
        : {}),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(
      "We couldn't reach the service. Check your connection and try again.",
      0,
    );
  }
  if (binary && response.ok) return response.blob();
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      "The service is temporarily unavailable. Please try again.",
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
      ),
      code = result.error?.code;
    let retryAfter = Number(response.headers.get("Retry-After")) || 0;
    if (code === "OTP_COOLDOWN")
      retryAfter =
        Number(result.message?.match(/wait (\d+) seconds/i)?.[1]) || retryAfter;
    const authPath = path.startsWith("/auth/");
    const message =
      code === "BACKEND_UNAVAILABLE"
        ? "The backend server is unavailable. Please try again shortly."
        : code === "DATABASE_UNAVAILABLE"
          ? "The database service is temporarily unavailable. Please try again shortly."
          : code === "DATABASE_SCHEMA_NOT_READY"
            ? "The service is being updated. Please try again shortly."
            : response.status >= 500
              ? code === "GOOGLE_OAUTH_NOT_CONFIGURED"
                ? "Google sign-in is not configured. Please sign in with your username and password."
                : "The service is temporarily unavailable. Please try again."
              : code === "CUSTOMER_ACCOUNT_DISABLED"
                ? "This customer account is disabled. Contact support for assistance."
                : response.status === 401 && !authPath
                  ? "Your session has expired. Please sign in again."
                  : response.status === 403 && !authPath
                    ? "You don't have permission to access this resource."
                    : response.status === 404 && !authPath
                      ? "This resource could not be found."
                      : response.status === 429
                        ? code === "OTP_COOLDOWN"
                          ? result.message
                          : "Too many requests. Please wait and try again."
                        : Object.keys(fields).length
                          ? "Please correct the highlighted fields and try again."
                          : result.message ||
                            "We couldn't complete your request. Please try again.";
    throw new ApiError(message, response.status, fields, code, retryAfter);
  }
  return result.data;
}
// Public authentication calls never attach or refresh a protected customer session.
/** @param {string} path @param {RequestOptions} options */
export function authRequest(path, options = {}) {
  return raw(path, options);
}
/** @param {string} path @param {RequestOptions} options */
export async function request(path, options = {}) {
  const session = getCustomerSession();
  try {
    return await raw(path, options, session.accessToken);
  } catch (error) {
    if (error.code === "CUSTOMER_ACCOUNT_DISABLED") {
      setCustomerSession(null);
      throw error;
    }
    if (error.status !== 401) throw error;
    if (!session.refreshToken) {
      setCustomerSession(null);
      throw error;
    }
    // A late 401 from a concurrent request can already have a newer token available.
    const current = getCustomerSession();
    if (current.accessToken && current.accessToken !== session.accessToken) {
      try {
        return await raw(path, options, current.accessToken);
      } catch (retryError) {
        if (
          (retryError.status === 401 ||
            retryError.code === "CUSTOMER_ACCOUNT_DISABLED") &&
          getCustomerSession().accessToken === current.accessToken
        )
          setCustomerSession(null);
        throw retryError;
      }
    }
    if (!refreshing)
      refreshing = raw("/auth/customer/refresh", {
        method: "POST",
        body: { refreshToken: session.refreshToken },
      })
        .then((tokens) => {
          if (getCustomerSession().refreshToken !== session.refreshToken)
            throw new ApiError(
              "The session changed. Please sign in again.",
              401,
            );
          setCustomerSession(tokens, "refresh");
          return tokens;
        })
        .catch((e) => {
          if (getCustomerSession().refreshToken === session.refreshToken)
            setCustomerSession(null);
          throw e;
        })
        .finally(() => {
          refreshing = null;
        });
    const tokens = await refreshing;
    try {
      return await raw(path, options, tokens.accessToken);
    } catch (e) {
      if (e.status === 401 || e.code === "CUSTOMER_ACCOUNT_DISABLED")
        setCustomerSession(null);
      throw e;
    }
  }
}
export async function customerLogout() {
  const session = getCustomerSession();
  setCustomerSession(null);
  if (session.refreshToken)
    await raw("/auth/customer/logout", {
      method: "POST",
      body: { refreshToken: session.refreshToken },
    });
}
export const rentalPath = "/agreements/house-rental";
