import React, { useCallback, useEffect, useState } from "react";
import { request } from "../customer/api.js";
import { useDialog } from "./useDialog.js";
export const money = (value) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
      }).format(Number(value));
export const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const label = (value) =>
  value
    ? value
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : "—";
export function go(to) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new Event("app:navigate"));
}
export function useApi(path, client = request) {
  const [version, setVersion] = useState(0),
    [state, setState] = useState({ loading: !!path, data: null, error: null });
  useEffect(() => {
    const c = new AbortController();
    if (!path) {
      setState({ loading: false, data: null, error: null });
      return;
    }
    setState({ loading: true, data: null, error: null });
    client(path, { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) setState({ loading: false, data, error: null });
      })
      .catch((error) => {
        if (!c.signal.aborted) setState({ loading: false, data: null, error });
      });
    return () => c.abort();
  }, [path, client, version]);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  return { ...state, reload };
}
export function Feedback({ error, success }) {
  return (
    <>
      {error && (
        <div className="ops-alert" role="alert">
          {error.message || error}
        </div>
      )}
      {success && (
        <div className="ops-success" role="status">
          {success}
        </div>
      )}
    </>
  );
}
export function Remote({ state, children }) {
  return state.loading ? (
    <p role="status" className="ops-loading">
      Loading…
    </p>
  ) : state.error ? (
    <>
      <Feedback error={state.error} />
      <button className="ops-secondary" onClick={state.reload}>
        Retry
      </button>
    </>
  ) : state.data ? (
    children
  ) : null;
}
export function Badge({ value }) {
  return (
    <span className={`ops-badge badge-${value?.toLowerCase()}`}>
      {label(value)}
    </span>
  );
}
export function Pairs({ rows }) {
  return (
    <dl className="ops-pairs">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Modal({ title, onClose, children, busy = false }) {
  const { ref, titleId } = useDialog();
  return (
    <dialog
      ref={ref}
      className="ops-modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="ops-modal-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          disabled={busy}
          aria-label="Close dialog"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Pager({ pagination, page, onPage }) {
  return (
    <div className="ops-pager">
      <span>
        {pagination
          ? `${pagination.total} records · Page ${page} of ${Math.max(1, pagination.totalPages)}`
          : ""}
      </span>
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Prev
      </button>
      <button
        disabled={!pagination || page >= pagination.totalPages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </div>
  );
}
export async function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const ORDER_TRANSITIONS = {
  PENDING_PAYMENT: ["CANCELLED"],
  PAYMENT_CONFIRMED: [
    "PROCESSING",
    "PRINTED",
    "DISPATCHED",
    "DELIVERED",
    "CANCELLED",
  ],
  PROCESSING: ["PRINTED", "DISPATCHED", "DELIVERED", "CANCELLED"],
  PRINTED: ["PROCESSING", "DISPATCHED", "DELIVERED", "CANCELLED"],
  DISPATCHED: ["PROCESSING", "PRINTED", "DELIVERED", "CANCELLED"],
  DELIVERED: ["PROCESSING", "PRINTED", "DISPATCHED", "CANCELLED"],
  CANCELLED: [],
};
export const TYPE_PATH = {
  HOUSE_RENTAL: "house-rental",
  LEASE: "lease",
  SHOP_RENTAL: "shop-rental",
  SHOP_LEASE: "shop-lease",
  CUSTOMIZED_LEGAL: "customized-legal",
};
export const paidOrder = (order) =>
  !!order?.paidAt ||
  [
    "PAYMENT_CONFIRMED",
    "PROCESSING",
    "PRINTED",
    "DISPATCHED",
    "DELIVERED",
  ].includes(order?.status);

export const dateOnly = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        timeZone: "UTC",
        dateStyle: "medium",
      })
    : "?";
