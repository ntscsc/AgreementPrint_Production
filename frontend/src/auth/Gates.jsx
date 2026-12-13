import React, { useEffect, useState } from "react";
import { getAccessToken, request, customerLogout } from "../customer/api.js";
import { adminSession, adminRequest, adminLogout } from "../admin/api.js";
export function move(to, replace = false) {
  window.history[replace ? "replaceState" : "pushState"]({}, "", to);
  window.dispatchEvent(new Event("app:navigate"));
}
export function destination(role, value) {
  const fallback =
    role === "admin" ? "/admin/dashboard" : "/customer/dashboard";
  try {
    if (
      !value ||
      !value.startsWith("/") ||
      value.startsWith("//") ||
      value.includes("\\")
    )
      return fallback;
    const u = new URL(value, window.location.origin);
    if (
      u.origin !== window.location.origin ||
      !(role === "admin"
        ? u.pathname === "/admin" || u.pathname.startsWith("/admin/")
        : u.pathname.startsWith("/customer/")) ||
      /\/(login|signup|callback)(\/|$)/.test(u.pathname)
    )
      return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
export function loginPath(role) {
  const current = window.location.pathname + window.location.search;
  return `/${role}/login?next=${encodeURIComponent(destination(role, current))}`;
}
export function RoleGate({ role = "customer", children }) {
  const isAdmin = role === "admin",
    client = isAdmin ? adminRequest : request,
    event = isAdmin ? "admin:session" : "customer:session",
    has = () => !!(isAdmin ? adminSession()?.accessToken : getAccessToken());
  const [signed, setSigned] = useState(has),
    [version, setVersion] = useState(0),
    [state, setState] = useState({ loading: true, user: null, error: null });
  useEffect(() => {
    const sync = (e) => {
      if (e.detail?.reason === "refresh") return;
      setSigned(has());
      setVersion((n) => n + 1);
    };
    window.addEventListener(event, sync);
    return () => window.removeEventListener(event, sync);
  }, [role]);
  useEffect(() => {
    if (!signed) {
      const timer = window.setTimeout(() => move(loginPath(role), true), 0);
      return () => window.clearTimeout(timer);
    }
    const c = new AbortController();
    setState({ loading: true, user: null, error: null });
    client(`/auth/${role}/me`, { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted)
          setState({ loading: false, user: data[role], error: null });
      })
      .catch((error) => {
        if (!c.signal.aborted) setState({ loading: false, user: null, error });
      });
    return () => c.abort();
  }, [signed, version, role, client]);
  if (!signed) return null;
  if (state.loading)
    return (
      <div className="auth-session-status" role="status">
        Checking your {role} session…
      </div>
    );
  if (state.error)
    return (
      <div className="auth-session-status">
        <p role="alert">{state.error.message}</p>
        <button onClick={() => setVersion((n) => n + 1)}>Retry</button>
        <button
          onClick={async () => {
            try {
              await (isAdmin ? adminLogout() : customerLogout());
            } catch {
              /* Local sign-out is already applied. */
            }
          }}
        >
          Sign Out
        </button>
      </div>
    );
  return state.user
    ? typeof children === "function"
      ? children(state.user)
      : children
    : null;
}
