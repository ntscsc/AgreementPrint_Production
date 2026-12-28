import React, { useEffect, useState, useSyncExternalStore } from "react";
import { subscribeReadiness, readinessSnapshot, ensureBackendReady, dismissReadiness } from "./backend-readiness.js";
import "./global-loading.css";

const messages = [
  "Preparing your experience...",
  "Connecting you securely...",
  "Agreement preparation made simple.",
  "Rental and lease agreements, made convenient.",
  "Getting everything ready for you...",
  "Thank you for your patience.",
];

export default function GlobalLoading() {
  const { loading, error } = useSyncExternalStore(subscribeReadiness, readinessSnapshot);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % messages.length), 2000);
    return () => clearInterval(timer);
  }, [loading]);
  useEffect(() => {
    const popup = window.googleLoadingPopup;
    if (!loading || !popup) return;
    try {
      const doc = popup.document;
      if (!doc.querySelector(".global-loading")) {
        doc.title = "AgreementPrint";
        document.querySelectorAll('link[rel="stylesheet"], style').forEach(node =>
          doc.head.appendChild(node.cloneNode(true)));
        doc.body.replaceChildren(document.querySelector(".global-loading").cloneNode(true));
      }
      doc.querySelector('[role="status"]').textContent = messages[index];
    } catch { /* Provider navigation ends access to the popup. */ }
  }, [loading, index]);
  if (!loading && !error) return null;
  return <div className="global-loading" role="dialog" aria-modal="true" aria-label="Service availability">
    {loading && <div className="global-loading-spinner" aria-hidden="true" />}
    <strong>agreementprint.in</strong>
    <p role={error ? "alert" : "status"}>{error || <span key={index}>{messages[index]}</span>}</p>
    {error && <div>
      <button onClick={() => ensureBackendReady(true).catch(() => {})}>Retry</button>
      <button onClick={dismissReadiness}>Close</button>
    </div>}
  </div>;
}
