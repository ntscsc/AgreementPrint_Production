import React, { useEffect, useRef, useState } from "react";
import { adminRequest } from "./api.js";
import {
  useApi,
  Remote,
  Feedback,
  Modal,
  Pager,
  Pairs,
  money,
  dateTime,
} from "../shared/Operations.jsx";
import "./monthly-commissions.css";

export function currentCommissionMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  return `${parts.find((p) => p.type === "year").value}-${parts.find((p) => p.type === "month").value}`;
}
const monthLabel = (month) =>
  new Intl.DateTimeFormat("en-IN", {
    year: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date(month + "-01T00:00:00Z"));
const payout = (value) =>
  ({
    UNPAID: "Unpaid",
    PARTIALLY_PAID: "Partially Paid",
    PAID: "Paid",
    NO_COMMISSION: "No Commission",
  })[value] || value;
export default function MonthlyCommissions({ revision = 0, onSettled }) {
  const [month, setMonth] = useState(currentCommissionMonth),
    [search, setSearch] = useState(""),
    [draft, setDraft] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(null),
    [notice, setNotice] = useState("");
  const state = useApi(
    `/admin/commissions/monthly?month=${month}&page=${page}&limit=5${search ? `&search=${encodeURIComponent(search)}` : ""}${status ? `&status=${status}` : ""}`,
    adminRequest,
  );
  const previousRevision = useRef(revision);
  useEffect(() => {
    if (previousRevision.current !== revision) {
      previousRevision.current = revision;
      state.reload();
    }
  }, [revision]);
  const data = state.data?.month === month ? state.data : null;
  return (
    <section className="ops-card monthly-commissions">
      <div className="ops-card-head">
        <h2>Monthly Commission Records</h2>
        <strong>{monthLabel(month)}</strong>
      </div>
      <Feedback success={notice} />
      <form
        className="monthly-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(draft.trim());
          setPage(1);
          setSelected(null);
        }}
      >
        <label>
          Commission month
          <input
            type="month"
            aria-label="Commission month"
            required
            min="2000-01"
            max="2099-12"
            value={month}
            onChange={(event) => {
              if (/^20\d{2}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                setMonth(event.target.value);
                setPage(1);
                setSelected(null);
                setNotice("");
              }
            }}
          />
        </label>
        <label>
          Broker name or agent code
          <input
            aria-label="Search monthly brokers"
            maxLength={100}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (!event.target.value.trim()) {
                setSearch("");
                setPage(1);
                setSelected(null);
              }
            }}
            placeholder="Search broker name or agent code"
          />
        </label>
        <button className="ops-secondary">Search</button>
        <label>
          Payout status
          <select
            aria-label="Monthly payout status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
              setSelected(null);
            }}
          >
            <option value="">All Statuses</option>
            {["UNPAID", "PARTIALLY_PAID", "PAID", "NO_COMMISSION"].map(
              (value) => (
                <option key={value} value={value}>
                  {payout(value)}
                </option>
              ),
            )}
          </select>
        </label>
      </form>
      <p className="ops-note monthly-summary-note">
        Summary covers all eligible referrals for the selected month in
        Asia/Kolkata. Table filters do not change these totals.
      </p>
      {state.error?.fields && (
        <ul role="alert">
          {Object.entries(state.error.fields).map(([key, value]) => (
            <li key={key}>
              {{
                month: "Commission month",
                search: "Broker search",
                status: "Payout status",
                page: "Page",
                limit: "Page size",
              }[key.replace(/^query\./, "")] || "Request"}
              :{" "}
              {key.startsWith("params.")
                ? "Unable to load monthly commissions. Please retry."
                : value}
            </li>
          ))}
        </ul>
      )}
      <Remote
        state={{
          ...state,
          data,
          loading: state.loading || (!data && !state.error),
        }}
      >
        {data && (
          <>
            <div className="monthly-summary">
              {[
                ["Referred Orders", data.summary.referredOrders],
                ["Total Commission", money(data.summary.totalCommission)],
                ["Paid Commission", money(data.summary.paidCommission)],
                ["Pending Commission", money(data.summary.pendingCommission)],
              ].map(([name, value]) => (
                <div key={name}>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <div className="ops-table-scroll" role="region" aria-label="Broker commissions table. Use arrow keys to scroll." tabIndex={0}>
              <table className="monthly-table">
                <thead>
                  <tr>
                    {[
                      "Broker Name",
                      "Agent Code",
                      "Referred Orders",
                      "Total Commission",
                      "Paid Commission",
                      "Pending Commission",
                      "Payout Status",
                      "Action",
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.records.map((row) => (
                    <tr key={row.brokerId}>
                      <td>
                        {row.broker.name}
                        {!row.broker.isActive && (
                          <small className="monthly-inactive">Inactive</small>
                        )}
                      </td>
                      <td>{row.broker.agentCode}</td>
                      <td>{row.referredOrders}</td>
                      <td>{money(row.totalCommission)}</td>
                      <td>{money(row.paidCommission)}</td>
                      <td>{money(row.pendingCommission)}</td>
                      <td>
                        <span
                          className={`monthly-payout monthly-${row.payoutStatus.toLowerCase()}`}
                        >
                          {payout(row.payoutStatus)}
                        </span>
                      </td>
                      <td>
                        <div className="monthly-actions">
                          <button
                            className="ops-link"
                            onClick={() =>
                              setSelected({ id: row.brokerId, confirm: false })
                            }
                          >
                            View Details
                          </button>
                          {Number(row.pendingCommission) > 0 && (
                            <button
                              className="ops-primary"
                              onClick={() =>
                                setSelected({ id: row.brokerId, confirm: true })
                              }
                            >
                              Settle Commission
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.records.length && (
              <p className="ops-empty">
                No commission records found. No eligible referral commissions
                match your search for the selected month.
              </p>
            )}
            <Pager pagination={data.pagination} page={page} onPage={setPage} />
          </>
        )}
      </Remote>
      {selected && (
        <MonthlyDetail
          key={month + selected.id}
          brokerId={selected.id}
          month={month}
          initiallyConfirm={selected.confirm}
          onClose={() => setSelected(null)}
          onSaved={() => {
            state.reload();
            onSettled?.();
            setNotice("Monthly commission settlement recorded.");
          }}
        />
      )}
    </section>
  );
}
function MonthlyDetail({
  brokerId,
  month,
  initiallyConfirm,
  onClose,
  onSaved,
}) {
  const state = useApi(
    `/admin/commissions/monthly/${brokerId}?month=${month}`,
    adminRequest,
  );
  const [confirm, setConfirm] = useState(initiallyConfirm),
    [reference, setReference] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    detail = state.data?.detail;
  async function settle(event) {
    event.preventDefault();
    if (lock.current || !detail?.reviewToken) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`/admin/commissions/monthly/${brokerId}/settle`, {
        method: "POST",
        body: {
          month,
          reviewToken: detail.reviewToken,
          ...(reference.trim() ? { paymentReference: reference.trim() } : {}),
        },
      });
      setConfirm(false);
      state.reload();
      onSaved();
    } catch (exception) {
      setError(exception.message);
      setConfirm(false);
      state.reload();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        confirm
          ? "Confirm Monthly Commission Settlement"
          : "Broker Monthly Commission Details"
      }
      onClose={busy ? () => {} : onClose}
      busy={busy}
    >
      <div className="monthly-detail">
        <Feedback error={error} />
        <Remote state={state}>
          {detail && (
            <>
              <Pairs
                rows={[
                  ["Broker name", detail.broker.name],
                  ["Agent code", detail.broker.agentCode],
                  ["Commission month", monthLabel(month)],
                  ["Referred orders", detail.referredOrders],
                  ["Total monthly commission", money(detail.totalCommission)],
                  ["Previously paid commission", money(detail.paidCommission)],
                  ["Outstanding commission", money(detail.pendingCommission)],
                  ["Payout status", payout(detail.payoutStatus)],
                ]}
              />
              {confirm ? (
                <form onSubmit={settle} className="monthly-settlement">
                  <p>
                    Confirm this settlement only after the commission payment
                    has been made to the broker. This action records the payout
                    in the system.
                  </p>
                  <p>
                    <strong>{detail.outstandingRecords}</strong> outstanding
                    commission records included.
                  </p>
                  <label>
                    External payment reference (optional)
                    <input
                      maxLength={200}
                      value={reference}
                      disabled={busy}
                      onChange={(event) => setReference(event.target.value)}
                    />
                  </label>
                  <div className="monthly-actions">
                    <button
                      type="button"
                      className="ops-secondary"
                      disabled={busy}
                      onClick={() => setConfirm(false)}
                    >
                      Cancel
                    </button>
                    <button
                      className="ops-primary"
                      disabled={busy || !detail.reviewToken}
                    >
                      {busy
                        ? "Recording settlement..."
                        : "Confirm & Mark as Paid"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {detail.reviewToken && (
                    <button
                      className="ops-primary"
                      onClick={() => {
                        setConfirm(true);
                        setError("");
                      }}
                    >
                      Settle Commission
                    </button>
                  )}
                  <h3>Individual Referred Orders</h3>
                  <div className="ops-table-scroll" role="region" aria-label="Broker commissions table. Use arrow keys to scroll." tabIndex={0}>
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Order ID",
                            "Customer",
                            "Agreement Type",
                            "Payment Date",
                            "Order Amount",
                            "Commission Rate",
                            "Commission",
                            "Payout Status",
                            "Paid Date",
                          ].map((title) => (
                            <th key={title}>{title}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {detail.records.map((record) => (
                          <tr key={record.id}>
                            <td>
                              <a
                                href={`/admin/orders/${record.order.id}`}
                                data-route
                              >
                                {record.order.orderNumber}
                              </a>
                            </td>
                            <td>
                              {record.order.customer.fullName || "Customer"}
                            </td>
                            <td>{record.order.agreement.agreementType.name}</td>
                            <td>{dateTime(record.order.paidAt)}</td>
                            <td>{money(record.orderAmount)}</td>
                            <td>{record.commissionRate}%</td>
                            <td>{money(record.commissionAmount)}</td>
                            <td>
                              {record.status === "PAID"
                                ? "Paid"
                                : record.status === "APPROVED"
                                  ? "Unpaid (Approved)"
                                  : "Unpaid (To Commission)"}
                            </td>
                            <td>
                              {record.paidAt
                                ? dateTime(record.paidAt)
                                : "Not recorded"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!detail.records.length && (
                    <p>No eligible referred orders in this month.</p>
                  )}
                  <h3>Settlement History</h3>
                  {detail.settlements.length ? (
                    <ul className="admin-list">
                      {detail.settlements.map((settlement) => (
                        <li key={settlement.id}>
                          <div>
                            <strong>{money(settlement.metadata.amount)}</strong>
                            <p>
                              {settlement.metadata.recordCount} records -{" "}
                              {dateTime(settlement.createdAt)}
                            </p>
                            <small>
                              Recorded by administrator {settlement.actorId}
                            </small>
                            {settlement.metadata.paymentReference && (
                              <p>{settlement.metadata.paymentReference}</p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      No monthly settlements recorded. Historical individual
                      payouts remain listed above.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </Remote>
      </div>
    </Modal>
  );
}
