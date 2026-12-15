import React, { useEffect, useRef, useState } from "react";
import {
  authRequest,
  getAccessToken,
  setCustomerSession,
  request,
} from "../customer/api.js";
import { adminSession, adminRequest, adminLogin } from "../admin/api.js";
import { destination, move } from "./Gates.jsx";
import { startGoogle, finishGoogleCallback } from "./google.js";
import { PolicyReferences } from "../legal/Pages.jsx";
import AppBrand from "../shared/AppBrand.jsx";
import { useDialog } from "../shared/useDialog.js";
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_HREF,
} from "../shared/support.js";
import "./auth.css";
const nextFor = (role) =>
  destination(role, new URLSearchParams(window.location.search).get("next"));
const linkFor = (path, role) =>
  `${path}?next=${encodeURIComponent(nextFor(role))}`;
function AuthFrame({ admin = false, signup = false, children = null, onInfo }) {
  return (
    <div
      className={`auth-app ${admin ? "auth-admin" : signup ? "auth-signup" : "auth-login"}`}
    >
      <header className="auth-header">
        <AppBrand href="/" data-route className="auth-wordmark" />
        <div>
          <a href="/" data-route>
            ← Back
          </a>
        </div>
      </header>
      <main className="auth-main">{children}</main>
    </div>
  );
}
function Portals({ admin = false }) {
  return (
    <>
      <div className="auth-portal-caption">
        <span>SELECT PORTAL MODE</span>
        <small>{admin ? "STAFF ACCESS" : "SELF-SERVICE"}</small>
      </div>
      <nav className="auth-portals" aria-label="Select portal mode">
        <a
          className={!admin ? "active" : ""}
          href={linkFor("/customer/login", "customer")}
          data-route
        >
          <img src="/assets/auth/customer.png" alt="" width="14" height="14" />{" "}
          Customer
        </a>
        <a
          className={admin ? "active" : ""}
          href={linkFor("/admin/login", "admin")}
          data-route
        >
          <img src="/assets/auth/shield.png" alt="" width="14" height="14" />{" "}
          Admin
        </a>
      </nav>
    </>
  );
}
function Alert({ error, success }) {
  return (
    <>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="auth-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
function Info({ title, onClose }) {
  const { ref, titleId } = useDialog();
  return (
    <dialog
      ref={ref}
      className="auth-info"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p>
        {title === "Password assistance"
          ? "Password reset is not available through this application. Contact your IT administrator for assistance."
          : "For information or assistance, contact the NetTimeSystems support desk."}
      </p>
      <a href={CUSTOMER_SUPPORT_HREF}>{CUSTOMER_SUPPORT_EMAIL}</a>
      <button className="auth-submit" onClick={onClose}>
        Close
      </button>
    </dialog>
  );
}
export function Authentication({ role = "customer", signup = false }) {
  const admin = role === "admin",
    [name, setName] = useState(""),
    [username, setUsername] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [busy, setBusy] = useState(false),
    [googleBusy, setGoogleBusy] = useState(false),
    [checking, setChecking] = useState(
      !!(admin ? adminSession()?.accessToken : getAccessToken()),
    ),
    [error, setError] = useState(
      new URLSearchParams(window.location.search).get("reason") === "disabled"
        ? "Your account is disabled. Contact support for assistance."
        : "",
    ),
    [success, setSuccess] = useState(""),
    [fields, setFields] = useState({}),
    [info, setInfo] = useState("");
  const lock = useRef(false),
    googleCleanup = useRef(null),
    next = admin ? "/admin/dashboard" : nextFor(role);
  useEffect(() => {
    const c = new AbortController();
    const token = admin ? adminSession()?.accessToken : getAccessToken();
    if (!token) {
      setChecking(false);
      return;
    }
    setChecking(true);
    (admin ? adminRequest : request)(`/auth/${role}/me`, { signal: c.signal })
      .then(() => {
        if (!c.signal.aborted) move(next, true);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setChecking(false);
        }
      });
    return () => c.abort();
  }, [role, signup]);
  useEffect(
    () => () => {
      googleCleanup.current?.();
    },
    [],
  );
  function fail(e) {
    setError(e.message);
    setFields({ ...e.fields, name: e.fields?.fullName || e.fields?.name });
  }
  async function login(e) {
    e.preventDefault();
    if (lock.current || googleBusy) return;
    if (!admin && signup && password !== confirmPassword) {
      setFields({ confirmPassword: "Passwords do not match." });
      return;
    }
    if (!admin && new TextEncoder().encode(password).length > 72) {
      setFields({ password: "Password must not exceed 72 UTF-8 bytes." });
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setFields({});
    try {
      if (admin) await adminLogin(email.trim(), password);
      else {
        const session = await authRequest(
          `/auth/customer/${signup ? "signup" : "login"}`,
          {
            method: "POST",
            body: {
              username: username.trim().toLowerCase(),
              password,
              ...(signup ? { fullName: name.trim(), confirmPassword } : {}),
            },
          },
        );
        setCustomerSession(session);
      }
      setPassword("");
      move(next);
    } catch (e) {
      fail(e);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function google() {
    if (lock.current || googleBusy) return;
    setError("");
    setGoogleBusy(true);
    googleCleanup.current = await startGoogle({
      onSuccess: () => move(next),
      onError: fail,
      onFinish: () => setGoogleBusy(false),
    });
  }
  return (
    <AuthFrame admin={admin} signup={signup} onInfo={setInfo}>
      {checking ? (
        <div className="auth-session-status" role="status">
          Checking your session…
        </div>
      ) : (
        <>
          <section className="auth-card">
            {!signup && <Portals admin={admin} />}
            <div className="auth-card-body">
              <h1>
                {admin
                  ? "Admin Login"
                  : signup
                    ? "Create your Agreement Print account"
                    : "Welcome back"}
              </h1>
              <p className="auth-description">
                {admin
                  ? "Sign in with your internal credentials to access order processing and operations."
                  : signup
                    ? "Create an account to prepare agreements, manage orders, and track delivery."
                    : "Sign in to continue to your Agreement Print account."}
              </p>
              {!admin && signup && (
                <div className="auth-account-guidance auth-signup-guidance">
                  <strong>Don't have a Gmail account?</strong>
                  <p>
                    You can register using a username and password. A Google
                    account is not required.
                  </p>
                </div>
              )}
              <Alert error={error} success={success} />
              <form onSubmit={login}>
                {admin ? (
                  <>
                    <label htmlFor="auth-email">ADMIN EMAIL</label>
                    <div className="auth-input-icon">
                      <img
                        src="/assets/auth/email.png"
                        alt=""
                        width="16"
                        height="16"
                      />
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="username"
                        required
                        maxLength={255}
                        value={email}
                        disabled={busy}
                        onChange={(e) => setEmail(e.target.value)}
                        aria-invalid={!!fields.email}
                      />
                    </div>
                    {fields.email && (
                      <p className="auth-field-error">{fields.email}</p>
                    )}
                    <div className="auth-label-row">
                      <label htmlFor="auth-password">PASSWORD</label>
                      <button
                        type="button"
                        onClick={() => setInfo("Password assistance")}
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="auth-input-icon">
                      <img
                        src="/assets/auth/lock.png"
                        alt=""
                        width="14"
                        height="14"
                      />
                      <input
                        id="auth-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        minLength={8}
                        maxLength={128}
                        value={password}
                        disabled={busy}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={!!fields.password}
                      />
                      <button
                        type="button"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((v) => !v)}
                      >
                        <img
                          src="/assets/auth/eye.png"
                          alt=""
                          width="16"
                          height="16"
                        />
                      </button>
                    </div>
                    {fields.password && (
                      <p className="auth-field-error">{fields.password}</p>
                    )}
                  </>
                ) : (
                  <>
                    {signup && (
                      <>
                        <label htmlFor="auth-name">FULL NAME</label>
                        <input
                          id="auth-name"
                          name="name"
                          required
                          minLength={2}
                          autoComplete="name"
                          maxLength={100}
                          value={name}
                          disabled={busy || googleBusy}
                          onChange={(e) => {
                            setName(e.target.value);
                          }}
                          aria-invalid={!!fields.name}
                        />
                        {fields.name && (
                          <p className="auth-field-error">{fields.name}</p>
                        )}
                      </>
                    )}
                    <label htmlFor="auth-username">Username</label>
                    <input
                      id="auth-username"
                      autoComplete="username"
                      required
                      minLength={3}
                      maxLength={30}
                      placeholder="Enter your username"
                      value={username}
                      disabled={busy || googleBusy}
                      onChange={(e) => setUsername(e.target.value)}
                      aria-invalid={!!fields.username}
                    />
                    {fields.username && (
                      <p className="auth-field-error">{fields.username}</p>
                    )}
                    <label htmlFor="auth-password">Password</label>
                    <div className="auth-input-icon">
                      <input
                        id="auth-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={
                          signup ? "new-password" : "current-password"
                        }
                        required
                        minLength={8}
                        maxLength={72}
                        placeholder={
                          signup
                            ? "At least 8 characters"
                            : "Enter your password"
                        }
                        value={password}
                        disabled={busy || googleBusy}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={!!fields.password}
                      />
                      <button
                        type="button"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((v) => !v)}
                      >
                        <img
                          src="/assets/auth/eye.png"
                          alt=""
                          width="16"
                          height="16"
                        />
                      </button>
                    </div>
                    {fields.password && (
                      <p className="auth-field-error">{fields.password}</p>
                    )}
                    {signup && (
                      <>
                        <label htmlFor="auth-confirm-password">
                          Confirm password
                        </label>
                        <div className="auth-input-icon">
                          <input
                            id="auth-confirm-password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            required
                            value={confirmPassword}
                            disabled={busy || googleBusy}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            aria-invalid={!!fields.confirmPassword}
                          />
                          <button
                            type="button"
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            aria-pressed={showPassword}
                            onClick={() => setShowPassword((v) => !v)}
                          >
                            <img
                              src="/assets/auth/eye.png"
                              alt=""
                              width="16"
                              height="16"
                            />
                          </button>
                        </div>
                        {fields.confirmPassword && (
                          <p className="auth-field-error">
                            {fields.confirmPassword}
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
                {!admin && <PolicyReferences />}
                <button className="auth-submit" disabled={busy || googleBusy}>
                  {busy
                    ? admin
                      ? "Signing in…"
                      : "Verifying…"
                    : signup
                      ? "Create Account →"
                      : "Login →"}
                </button>
              </form>
              {!admin && (
                <>
                  <div className="auth-divider">
                    <span>OR</span>
                  </div>
                  <button
                    className="auth-google"
                    disabled={busy || googleBusy}
                    onClick={google}
                  >
                    <img
                      src="/assets/auth/google.png"
                      alt=""
                      width="16"
                      height="16"
                    />
                    {googleBusy
                      ? "Connecting to Google…"
                      : "Continue with Google"}
                  </button>
                  {!signup && (
                    <div className="auth-account-guidance auth-login-guidance">
                      <strong>Don't have a Gmail account?</strong>
                      <p>
                        You can create an account using a username and password.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="auth-card-footer">
              {admin ? null : signup ? (
                <span>
                  Already have an account?{" "}
                  <a href={linkFor("/customer/login", "customer")} data-route>
                    Login ›
                  </a>
                </span>
              ) : (
                <span>
                  Don't have an account?{" "}
                  <a href={linkFor("/customer/signup", "customer")} data-route>
                    Create Account
                  </a>
                </span>
              )}
            </div>
          </section>
          {signup && (
            <div className="auth-benefits">
              <div>
                <img
                  src="/assets/auth/legal.png"
                  alt=""
                  width="14"
                  height="14"
                />
                <strong>Legally Compliant</strong>
                <small>Indian Stamp Act 1899</small>
              </div>
              <div>
                <img
                  src="/assets/auth/delivery.png"
                  alt=""
                  width="14"
                  height="14"
                />
                <strong>Doorstep Delivery</strong>
                <small>Physical Stamp Papers</small>
              </div>
              <div>
                <img
                  src="/assets/auth/privacy.png"
                  alt=""
                  width="14"
                  height="14"
                />
                <strong>Non-Disclosure</strong>
                <small>Confidential Records</small>
              </div>
            </div>
          )}
        </>
      )}
      {info && <Info title={info} onClose={() => setInfo("")} />}
    </AuthFrame>
  );
}
export function GoogleCallback() {
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search),
      allowed = new URLSearchParams();
    for (const key of [
      "code",
      "state",
      "error",
      "scope",
      "authuser",
      "prompt",
      "hd",
    ])
      if (params.has(key)) allowed.set(key, params.get(key));
    finishGoogleCallback(allowed.toString())
      .then((session) => {
        if (!active) return;
        window.history.replaceState({}, "", window.location.pathname);
        if (window.opener) {
          window.opener.postMessage(
            {
              type: "nts:google-complete",
              session: {
                accessToken: session.accessToken,
                refreshToken: session.refreshToken,
              },
            },
            window.location.origin,
          );
          window.close();
        } else {
          setCustomerSession(session);
          let next;
          try {
            next = sessionStorage.getItem("nts.oauth.return");
            sessionStorage.removeItem("nts.oauth.return");
          } catch {}
          move(destination("customer", next), true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="auth-session-status">
      {error ? (
        <>
          <p role="alert">{error}</p>
          <a href="/customer/login" data-route>
            Return to sign in
          </a>
        </>
      ) : (
        <p role="status">Completing Google sign-in…</p>
      )}
    </div>
  );
}
