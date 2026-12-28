import { CustomizedRequests } from "./CustomizedRequests.jsx";
import CourierLabel from "./CourierLabel.jsx";
import { RoleGate } from "../auth/Gates.jsx";
import React, { useEffect, useRef, useState } from "react";
import { adminRequest, adminLogout } from "./api.js";
import {
  Badge,
  Feedback,
  Remote,
  Pairs,
  Pager,
  Modal,
  useApi,
  go,
  money,
  dateTime,
  label,
  ORDER_TRANSITIONS,
  saveBlob,
} from "../shared/Operations.jsx";
import { DocumentView } from "../customer/Workflow.jsx";
import "../shared/operations.css";
import AppBrand from "../shared/AppBrand.jsx";
import DeliverySnapshot from "../shared/DeliverySnapshot.jsx";
import MonthlyCommissions from "./MonthlyCommissions.jsx";
import TrackingUrlForm from "./TrackingUrlForm.jsx";
export function AdminGate({ children }) {
  return (
    <RoleGate role="admin">
      {(admin) => (
        <div className="admin-app">
          <AdminHeader admin={admin} />
          {children}
        </div>
      )}
    </RoleGate>
  );
}
function AdminHeader({ admin }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <header className="admin-header">
        <AppBrand
          href={window.location.href}
          onClick={(event) => {
            event.preventDefault();
            window.location.reload();
          }}
          className="admin-brand"
          subtitle="ADMIN PORTAL"
        />
        <nav aria-label="Admin navigation">
          {["Dashboard", "Orders", "Brokers", "Pricing"].map((n) => (
            <a
              key={n}
              data-route
              href={
                n === "Pricing"
                  ? "/admin/pricing"
                  : `/admin/dashboard${n === "Dashboard" ? "" : `?panel=${n.toLowerCase()}`}`
              }
            >
              {n}
            </a>
          ))}
        </nav>
        <div>
          <strong>{admin.fullName}</strong>
          <small>Administrator</small>
          <button
            className="ops-link"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await adminLogout();
              } catch {
                setError("Signed out locally; server logout was unavailable.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Signing out…" : "Sign Out"}
          </button>
        </div>
      </header>
      <Feedback error={error} />
    </>
  );
}
export function OrderStatusForm({ order, onSaved }) {
  const [next, setNext] = useState(""),
    [courier, setCourier] = useState(""),
    [tracking, setTracking] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const paymentConfirmed =
    !!order.paidAt &&
    order.payments?.some((payment) => payment.status === "COMPLETED");
  const lock = useRef(false),
    allowed = (ORDER_TRANSITIONS[order.status] || []).filter(
      (status) => status === "CANCELLED" || paymentConfirmed,
    );
  useEffect(() => {
    setNext("");
    setCourier(order.courierName || "");
    setTracking(order.trackingNumber || "");
  }, [order.id, order.status]);
  async function save(e) {
    e.preventDefault();
    if (lock.current || !next || !allowed.includes(next)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await adminRequest(`/admin/orders/${order.id}/status`, {
        method: "PATCH",
        body: {
          status: next,
          ...(note ? { note } : {}),
          ...(next === "DISPATCHED"
            ? { courierName: courier, trackingNumber: tracking }
            : {}),
        },
      });
      setSuccess("Fulfillment status saved.");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="admin-status-form" onSubmit={save}>
      <Feedback error={error} success={success} />
      {!paymentConfirmed && (
        <p className="ops-note">
          Payment must be confirmed before fulfillment can begin.
        </p>
      )}
      {!allowed.length && paymentConfirmed && (
        <p className="ops-note">
          No further fulfillment transitions are available.
        </p>
      )}
      <div className="ops-inline">
        <label>
          New fulfillment status
          <select
            aria-label={`Fulfillment status for ${order.orderNumber}`}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={busy || !allowed.length}
          >
            <option value="">Select next state</option>
            {allowed.map((s) => (
              <option value={s} key={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <button className="ops-primary" disabled={busy || !next}>
          {busy ? "Saving?" : "Save fulfillment status"}
        </button>
      </div>
      {next && (
        <div className="ops-form-grid">
          <label>
            Note (optional)
            <input
              maxLength={500}
              value={note}
              disabled={busy}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {next === "DISPATCHED" && (
            <>
              <label>
                Courier name
                <input
                  maxLength={100}
                  value={courier}
                  disabled={busy}
                  onChange={(e) => setCourier(e.target.value)}
                />
              </label>
              <label>
                Tracking number
                <input
                  maxLength={100}
                  value={tracking}
                  disabled={busy}
                  onChange={(e) => setTracking(e.target.value)}
                />
              </label>
            </>
          )}
          {next === "CANCELLED" && (
            <p className="ops-alert">Saving will cancel this order.</p>
          )}
        </div>
      )}
    </form>
  );
}
export function AdminDashboard() {
  const [revision, setRevision] = useState(0),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [searchDraft, setSearchDraft] = useState(""),
    [status, setStatus] = useState(""),
    [brokerId, setBrokerId] = useState(""),
    [brokerSearch, setBrokerSearch] = useState(""),
    [brokerPage, setBrokerPage] = useState(1),
    [modal, setModal] = useState(null),
    [notice, setNotice] = useState("");
  const [stats, setStats] = useState({});
  const [attempt, retryVisitors] = React.useReducer(n => n + 1, 0);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    async function load() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const data = await adminRequest("/admin/dashboard/visitors");
        if (!disposed) setStats({ data, updated: new Date().toLocaleTimeString() });
      } catch {
        if (!disposed) setStats(old => ({ ...old, failed: true }));
      } finally {
        pending = false;
      }
    }
    load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [attempt]);
  const metrics = useApi(`/admin/dashboard/metrics`, adminRequest),
    orders = useApi(
      `/admin/orders?page=${page}&limit=5${search ? `&search=${encodeURIComponent(search)}` : ""}${status ? `&status=${status}` : ""}${brokerId ? `&brokerId=${brokerId}` : ""}`,
      adminRequest,
    ),
    brokers = useApi(`/admin/brokers?page=${brokerPage}&limit=5`, adminRequest),
    brokerMatches = useApi(
      `/admin/brokers?page=1&limit=20${brokerSearch ? `&search=${encodeURIComponent(brokerSearch)}` : ""}`,
      adminRequest,
    );
  function refresh() {
    retryVisitors();
    metrics.reload();
    orders.reload();
    brokers.reload();
    brokerMatches.reload();
    setRevision((n) => n + 1);
  }
  useEffect(() => {
    const panel = new URLSearchParams(window.location.search).get("panel");
    if (panel === "brokers" || panel === "orders") {
      document
        .getElementById(panel === "brokers" ? "admin-brokers" : "admin-orders")
        ?.scrollIntoView();
    }
  }, [window.location.search]);
  const m = metrics.data?.metrics;
  return (
    <main className="admin-main">
      <Feedback success={notice} />
      <div className="admin-section-label">METRICS SNAPSHOT</div>
      <Remote state={metrics}>
        {m && (
          <section className="admin-metrics">
            {[
              ["Total Customers", m.customers.total, "Registered customers"],
              ["Total Orders", m.orders.total, "All agreement orders"],
              [
                "Completed Orders",
                m.orders.delivered,
                "Successfully delivered",
              ],
              ["Active Brokers", m.brokers.active, "Registered brokers"],
            ].map(([title, value, caption], index) => (
              <div className="ops-card" key={title}>
                <div className="admin-metric-label">
                  <small>{title}</small>
                  {index === 3 ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="9" cy="7" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3" /></svg> : <img
                    src={`/assets/operations/metric-${index}.png`}
                    alt=""
                    width={[17, 12.75, 14.167, 13.458, 14.875][index]}
                    height={[8.5, 14.167, 14.167, 14.875, 14.875][index]}
                  />}
                </div>
                <strong>{value}</strong>
                <p>{caption}</p>
              </div>
            ))}
          </section>
        )}
      </Remote>
      <div className="admin-section-label">WEBSITE VISITOR ANALYTICS</div>
      <section className="admin-metrics">
        {[
          ["All Time", "allTime", "Unique browsers since tracking upgrade"],
          ["Online Now", "onlineNow", "Active in the last 5 minutes"],
          ["Yesterday", "yesterday", "Unique browsers yesterday (IST)"],
          ["Today", "today", "Unique browsers today (IST)"],
        ].map(([title, key, description]) => (
          <div className="ops-card" key={key}>
            <div className="admin-metric-label">
              <small>{title}</small>
              <img src="/assets/operations/metric-3.png" width="14" height="15" alt="" />
            </div>
            <strong>{stats.data?.[key] ?? (stats.failed ? "?" : "?")}</strong>
            <p>{description}</p>
          </div>
        ))}
      </section>
      <p className="visitor-status" aria-live="polite">
        {stats.updated && "Last updated " + stats.updated}
        {stats.failed && <button className="ops-link" onClick={retryVisitors}> Analytics unavailable. Retry</button>}
      </p>
      <div id="admin-orders">
      <CustomizedRequests />
      <section className="ops-card admin-order-card">
        <div className="ops-card-head">
          <h2>Orders</h2>
          <button className="ops-link" onClick={orders.reload}>
            Refresh Orders
          </button>
        </div>
        <p>
          Successfully paid orders awaiting or progressing through fulfillment
        </p>
        <form
          className="admin-filters"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft.trim());
            setPage(1);
          }}
        >
          <input
            aria-label="Search orders"
            maxLength={100}
            placeholder="Search by order, customer, broker or agreement type…"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
          <button className="ops-secondary">Search</button>
          <input
            aria-label="Find broker"
            placeholder="Find broker by name or code"
            maxLength={100}
            value={brokerSearch}
            onChange={(e) => {
              setBrokerSearch(e.target.value);
              setBrokerId("");
              setPage(1);
            }}
          />
          <select
            aria-label="Broker filter"
            value={brokerId}
            onChange={(e) => {
              setBrokerId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All brokers</option>
            {brokerMatches.data?.brokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Order status filter"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All fulfillment statuses</option>
            {Object.keys(ORDER_TRANSITIONS)
              .filter((s) => s !== "PENDING_PAYMENT")
              .map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
          </select>
        </form>
        {brokerMatches.error && <Feedback error={brokerMatches.error} />}
        <Remote state={orders}>
          {orders.data && (
            <div className="ops-table-scroll" role="region" aria-label="Orders table. Use arrow keys to scroll." tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {[
                      "Order ID",
                      "Customer",
                      "Agreement Type",
                      "Broker Ref",
                      "Order Date",
                      "Action",
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orders.data?.orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.orderNumber}</strong>
                      </td>
                      <td>
                        {o.customer?.fullName}
                        <small>{o.customer?.mobile}</small>
                      </td>
                      <td>{o.agreement?.agreementType?.name}</td>
                      <td>{o.referralCode || "Direct"}</td>
                      <td>{dateTime(o.createdAt)}</td>
                      <td>
                        <a
                          className="ops-link"
                          href={`/admin/orders/${o.id}`}
                          data-route
                        >
                          View →
                        </a>
                      </td>
                    </tr>
                  ))}
                  {!orders.data.orders.length && (
                    <tr>
                      <td colSpan={6} className="ops-empty">
                        No paid orders match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            pagination={orders.data?.pagination}
            page={page}
            onPage={setPage}
          />
        </Remote>
      </section>
      </div>
      <div className="ops-card-head" id="admin-brokers">
        <div>
          <h2>Broker Commissions</h2>
          <p>
            Manage broker referrals, monthly commissions and payout settlements.
          </p>
        </div>
        <button
          className="ops-primary"
          onClick={() => setModal({ kind: "add-broker" })}
        >
          Add Broker
        </button>
      </div>
      <MonthlyCommissions
        revision={revision}
        onSettled={() => {
          metrics.reload();
          brokers.reload();
        }}
      />
      <div className="admin-bottom-grid">
        <section className="ops-card">
          <h2>Brokers Quick View</h2>
          <Remote state={brokers}>
            {brokers.data?.brokers.length ? (
              <ul className="admin-list">
                {brokers.data?.brokers.map((b) => (
                  <li key={b.id}>
                    <div>
                      <strong>{b.name}</strong>
                      <small>
                        {b.agentCode} · {b._count.orders} orders ·{" "}
                        {b.isActive ? "Active" : "Inactive"}
                      </small>
                    </div>
                    <button
                      className="ops-link"
                      onClick={() => setModal({ kind: "broker", id: b.id })}
                    >
                      View →
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No brokers found.</p>
            )}
            <Pager
              pagination={brokers.data?.pagination}
              page={brokerPage}
              onPage={setBrokerPage}
            />
          </Remote>
        </section>
      </div>
      {modal && (
        <AdminModal
          key={`${modal.kind}-${modal.id || revision}`}
          modal={modal}
          onClose={() => setModal(null)}
          onSaved={() => {
            refresh();
            setModal(null);
          }}
        />
      )}
    </main>
  );
}
function AdminModal({ modal, onClose, onSaved }) {
  if (modal.kind === "add-broker")
    return <BrokerForm onClose={onClose} onSaved={onSaved} />;
  if (modal.kind === "broker")
    return <BrokerDetails id={modal.id} onClose={onClose} onSaved={onSaved} />;
  return null;
}
function BrokerForm({ broker, onClose, onSaved }) {
  const [form, setForm] = useState({
      name: broker?.name ?? "",
      mobile: broker?.mobile ?? "",
      email: broker?.email ?? "",
      agentCode: broker?.agentCode ?? "",
    }),
    [error, setError] = useState(""),
    [errors, setErrors] = useState({}),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function save(e) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setErrors({});
    try {
      const body = { ...form, email: form.email || null };
      if (broker) {
        for (const key of Object.keys(body)) {
          if (body[key] === (broker[key] ?? null)) delete body[key];
        }
        if (!Object.keys(body).length) {
          setError("Change a broker detail before saving.");
          return;
        }
      }
      await adminRequest(broker ? `/admin/brokers/${broker.id}` : "/admin/brokers", {
        method: broker ? "PATCH" : "POST",
        body,
      });
      onSaved();
    } catch (e) {
      setError(e.message);
      setErrors(e.fields || {});
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal title={broker ? "Edit Broker" : "Add Broker"} onClose={onClose} busy={busy}>
      <Feedback error={error} />
      <form onSubmit={save}>
        <div className="ops-form-grid">
          {[
            ["name", "Broker name", "text", 200],
            ["mobile", "Mobile", "tel", 15],
            ["email", "Email (optional)", "email", 200],
            ["agentCode", "Agent code", "text", 30],
          ].map(([key, text, type, max]) => (
            <label key={key}>
              {text}
              <input
                type={type}
                required={key !== "email"}
                minLength={
                  key === "mobile"
                    ? 10
                    : key === "name"
                      ? 2
                      : key === "agentCode" ? 1 : undefined
                }
                maxLength={max}
                min={type === "number" ? 0 : undefined}
                max={type === "number" ? 100 : undefined}
                step={type === "number" ? "0.01" : undefined}
                value={form[key]}
                disabled={busy || (key === "agentCode" && broker?._count.orders > 0)}
                onChange={(e) =>
                  setForm((v) => ({ ...v, [key]: e.target.value }))
                }
              />
              {errors[key] && (
                <small className="ops-field-error">{errors[key]}</small>
              )}
            </label>
          ))}
        </div>
        <button className="ops-primary" disabled={busy}>
          {busy ? "Saving…" : broker ? "Save Changes" : "Create Broker"}
        </button>
      </form>
    </Modal>
  );
}
const payoutLabel = (status) =>
  status === "PAID"
    ? "Paid"
    : ["PENDING", "APPROVED"].includes(status)
      ? `Unpaid (${status === "APPROVED" ? "Approved" : "To Commission"})`
      : status === "CANCELLED"
        ? "Cancelled"
        : "No commission";
function BrokerDetails({ id, onClose, onSaved }) {
  const state = useApi(`/admin/brokers/${id}`, adminRequest),
    [page, setPage] = useState(1),
    referrals = useApi(
      `/admin/brokers/${id}/referrals?page=${page}&limit=5`,
      adminRequest,
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const b = state.data?.broker;
  const [editing, setEditing] = useState(false);
  if (editing && b)
    return <BrokerForm broker={b} onClose={() => setEditing(false)} onSaved={onSaved} />;
  return (
    <Modal title="Broker Details" onClose={onClose} busy={busy}>
      <Feedback error={error} />
      <Remote state={state}>
        {b && (
          <>
            <Pairs
              rows={[
                ["Name", b.name],
                ["Agent code", b.agentCode],
                ["Mobile", b.mobile],
                ["Email", b.email],
                ["Commission rate", `${b.commissionRate}%`],
                ["Referred orders", b._count.orders],
                ...b.commissionTotals.map((t) => [
                  payoutLabel(t.status),
                  `${t._count._all} records: ${money(t._sum.commissionAmount)}`,
                ]),
                ["Status", b.isActive ? "Active" : "Inactive"],
              ]}
            />
            <button className="ops-secondary" disabled={busy} onClick={() => setEditing(true)}>
              Edit Broker
            </button>
            <button
              className="ops-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await adminRequest(`/admin/brokers/${id}/status`, {
                    method: "PATCH",
                    body: { isActive: !b.isActive },
                  });
                  onSaved();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {b.isActive ? "Deactivate Broker" : "Activate Broker"}
            </button>
          </>
        )}
      </Remote>
      <h3>Referred Orders</h3>
      <Remote state={referrals}>
        <ul className="admin-list">
          {referrals.data?.referrals.map((r) => (
            <li key={r.id}>
              <a href={`/admin/orders/${r.id}`} data-route>
                {r.orderNumber}
              </a>
              <div>
                <strong>{r.customer?.fullName || "Customer"}</strong>
                <p>
                  {r.paidAt ? "Payment confirmed" : "Payment not confirmed"}
                </p>
                <Badge value={r.status} />
                <p>
                  {r.commission
                    ? `${payoutLabel(r.commission.status)}: ${money(r.commission.commissionAmount)}`
                    : "No commission recorded"}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {!referrals.data?.referrals.length && <p>No referrals found.</p>}
        <Pager
          pagination={referrals.data?.pagination}
          page={page}
          onPage={setPage}
        />
      </Remote>
    </Modal>
  );
}
const adminDocument = (id, signal) =>
  adminRequest(`/admin/documents/${id}/download?inline=true`, {
    binary: true,
    signal,
  });
export function AdminOrder({ orderId }) {
  const state = useApi(`/admin/orders/${orderId}`, adminRequest),
    preview = useApi(
      `/admin/orders/${orderId}/agreement-preview`,
      adminRequest,
    ),
    [zoom, setZoom] = useState(100),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [statusNotice, setStatusNotice] = useState("");
  const o = state.data?.order;
  const word = o?.agreementWordEligible && o.documents.find((doc) =>
    doc.documentType === "GENERATED_AGREEMENT_WORD" && doc.orderId === orderId && doc.status === "ACTIVE",
  );
  const legacyPdf = o?.documents.find((doc) =>
    doc.documentType === "GENERATED_AGREEMENT" && doc.status === "ACTIVE",
  );
  const customSource = o?.documents.find((doc) =>
    doc.documentType === "CUSTOMIZED_SOURCE" && doc.status === "ACTIVE",
  );
  const primaryDocument = word || legacyPdf || customSource;
  const downloadWord = !!word || (!!o?.agreementWordEligible && !legacyPdf);
  async function download(doc, word = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const record =
        doc ||
        (
          await adminRequest(`/admin/orders/${orderId}/agreement-word`, {
            method: "POST",
          })
        ).document;
      await saveBlob(await adminDocument(record.id), record.originalFilename);
      if (word) {
        if (!doc) state.reload();
        preview.reload();
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="admin-main admin-detail">
      <a href="/admin/dashboard" data-route className="ops-back">
        DASHBOARD / ORDERS
      </a>
      <h1>Order Details</h1>
      <p>
        Review customer parameters and inspect the agreement before dispatch.
      </p>
      <Feedback error={error} success={statusNotice} />
      <Remote state={state}>
        {o && (
          <>
            <section className="ops-card ops-order-strip">
              {[
                ["Order ID", o.orderNumber],
                ["Placed date", dateTime(o.createdAt)],
                ["Customer", o.customer.fullName],
                ["Deed classification", o.agreement.agreementType.name],
                ["Broker referral", o.broker?.agentCode || "Direct"],
                ["Settlement", money(o.totalAmount)],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </section>
            <div className="admin-fulfillment-grid">
              <section
                className="ops-card admin-fulfillment"
                aria-labelledby="fulfillment-heading"
              >
                <div className="ops-card-head">
                  <h2 id="fulfillment-heading">Fulfillment status</h2>
                  <Badge value={o.status} />
                </div>
                <p>
                  Update order processing and delivery. Each saved change
                  appears in customer tracking and status history.
                </p>
                <Pairs
                  rows={[
                    [
                      "Payment",
                      o.paidAt &&
                      o.payments.some(
                        (payment) => payment.status === "COMPLETED",
                      )
                        ? "Payment confirmed"
                        : "Payment not confirmed",
                    ],
                  ]}
                />
                <OrderStatusForm
                  order={o}
                  onSaved={() => {
                    setStatusNotice("Fulfillment status saved.");
                    state.reload();
                  }}
                />
              </section>
              <TrackingUrlForm order={o} />
            </div>
            <div className="ops-columns">
              <div>
                <section className="ops-card admin-preview">
                  <div className="ops-card-head">
                    <h2>
                      {o.agreement.agreementType.code === "CUSTOMIZED_LEGAL"
                        ? "Uploaded Original Document"
                        : "Agreement Preview"}
                    </h2>
                    <button
                      aria-label="Zoom out"
                      className="ops-link"
                      onClick={() => setZoom((n) => Math.max(60, n - 10))}
                    >
                      −
                    </button>
                    <span>{zoom}%</span>
                    <button
                      aria-label="Zoom in"
                      className="ops-link"
                      onClick={() => setZoom((n) => Math.min(180, n + 10))}
                    >
                      +
                    </button>
                    <button className="ops-link" aria-label="Fit to width" onClick={() => setZoom(100)}>
                      Fit
                    </button>
                    {(downloadWord || primaryDocument) && <button
                      className="ops-primary"
                      disabled={busy}
                      onClick={() => download(downloadWord ? word : primaryDocument, downloadWord)}
                    >
                      {downloadWord ? "Download Agreement (.docx)"
                        : legacyPdf ? "Download Legacy Agreement (.pdf)" : "Download Original Document"}
                    </button>}
                  </div>
                  <Remote state={preview}>
                    {o.agreement.agreementType.code === "CUSTOMIZED_LEGAL" ? (
                      <p>
                        The original document is attached below. Use Download to
                        retrieve it securely.{" "}
                        {o.agreement.customizedDetails?.description}
                      </p>
                    ) : preview.data?.preview.mode === "WORD_PENDING" ? (
                      <p>The Word document is awaiting generation. Use Download Agreement (.docx) to generate it and load the preview.</p>
                    ) : (
                      <DocumentView
                        preview={preview.data?.preview}
                        zoom={zoom}
                        fetchDocument={adminDocument}
                      />
                    )}
                  </Remote>
                </section>
                <section className="ops-card">
                  <h2>Order Documents</h2>
                  {downloadWord && !word && o.agreementWordFailedAt && (
                    <p role="status">The last Word generation attempt failed. Use the download button to retry.</p>
                  )}
                  {o.documents.length ? (
                    o.documents.map((d) => (
                      <div className="ops-card-head" key={d.id}>
                        <span>
                          {d.originalFilename} <Badge value={d.status} />
                        </span>
                        <button
                          className="ops-link"
                          disabled={busy}
                          onClick={() => download(d)}
                        >
                          {d.documentType === "GENERATED_AGREEMENT" ? "Download Legacy PDF" : "Download"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <p>No documents available.</p>
                  )}
                </section>
              </div>
              <aside>
                <section className="ops-card">
                  <h2>Customer Details</h2>
                  <Pairs
                    rows={[
                      ["Legal name", o.customer.fullName],
                      ["Phone", o.customer.mobile],
                      ["Email", o.customer.email],
                      [
                        "Mobile verified",
                        o.customer.mobileVerified ? "Yes" : "No",
                      ],
                    ]}
                  />
                </section>
                <section className="ops-card">
                  <h2>Referral Partner</h2>
                  {o.broker ? (
                    <Pairs
                      rows={[
                        ["Broker", o.broker.name],
                        ["Agent code", o.broker.agentCode],
                        ["Mobile", o.broker.mobile],
                        [
                          "Commission",
                          o.commission
                            ? money(o.commission.commissionAmount)
                            : "No commission",
                        ],
                        ["Commission status", o.commission?.statusLabel],
                      ]}
                    />
                  ) : (
                    <p>Direct order. No referral partner.</p>
                  )}
                </section>
                <section className="ops-card">
                  <h2>Settlement Details</h2>
                  <Pairs
                    rows={[
                      ["Timestamp", dateTime(o.paidAt)],
                      ...(o.agreement.agreementType.code === "CUSTOMIZED_LEGAL"
                        ? []
                        : [["Stamp paper", money(o.stampPaperCost)]]),
                      ["Preparation charge", money(o.baseAmount)],
                      ["Courier charge", money(o.courierCharge)],
                      ["Delivery region", label(o.deliveryRegion)],
                      ["Order total", money(o.totalAmount)],
                    ]}
                  />
                </section>
                <section className="ops-card">
                  <CourierLabel
                    key={JSON.stringify([
                      o.senderName,
                      o.senderAddress,
                      o.senderMobile,
                    ])}
                    order={o}
                    onSaved={state.reload}
                  />
                  <h2>Delivery</h2>
                  <DeliverySnapshot order={o} />
                  <Pairs
                    rows={[
                      ["Courier", o.courierName],
                      ["Tracking", o.trackingNumber],
                    ]}
                  />
                </section>
                <section className="ops-card">
                  <h2>Status History</h2>
                  <ul className="admin-list">
                    {o.statusHistory.map((h) => (
                      <li key={h.id || h.createdAt}>
                        <div>
                          <strong>{label(h.toStatus)}</strong>
                          <small>{dateTime(h.createdAt)}</small>
                          <p>{h.note}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              </aside>
            </div>
          </>
        )}
      </Remote>
    </main>
  );
}
