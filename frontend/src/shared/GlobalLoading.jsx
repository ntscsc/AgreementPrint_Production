import React, { useSyncExternalStore } from "react";
import { subscribeReadiness, readinessSnapshot, ensureBackendReady, dismissReadiness } from "./backend-readiness.js";
import "./global-loading.css";

export default function GlobalLoading() {
  const { loading, error, message } = useSyncExternalStore(subscribeReadiness, readinessSnapshot);
  if (!loading && !error) return null;
  return <div className="global-loading" role="dialog" aria-modal="true" aria-label="Service availability">
    {loading && <div className="global-loading-spinner" aria-hidden="true" />}
    <strong>AgreementPrint.in</strong>
    <p role={error ? "alert" : "status"}>{error || message}</p>
    {error && <div>
      <button onClick={() => ensureBackendReady(true).catch(() => {})}>Retry</button>
      <button onClick={dismissReadiness}>Close</button>
    </div>}
  </div>;
}
