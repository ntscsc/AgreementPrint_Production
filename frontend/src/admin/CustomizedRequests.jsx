import React, { useState } from "react";
import { adminRequest } from "./api.js";
import {
  Badge,
  Feedback,
  Remote,
  Pairs,
  Pager,
  useApi,
  dateTime,
  money,
  saveBlob,
} from "../shared/Operations.jsx";
import "./pricing.css";
export function CustomizedRequests() {
  const [scope, setScope] = useState("requests"),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1);
  const remote = useApi(
    `/admin/customized-requests?page=${page}&limit=10&scope=${scope}${status ? `&status=${status}` : ""}`,
    adminRequest,
  );
  return (
    <section className="ops-card" id="customized-requests">
      <h2>Customized Agreement Requests</h2>
      <p>
        Submitted requests appear here before payment. Fulfillment starts after
        verified payment.
      </p>
      <label>
        View
        <select
          value={scope}
          onChange={(event) => {
            setScope(event.target.value);
            setStatus("");
            setPage(1);
          }}
        >
          <option value="requests">Submitted quotation requests</option>
          <option value="history">Historical customized agreements</option>
        </select>
      </label>
      {scope === "history" && (
        <p>
          Historical records remain available for review. They are not
          automatically treated as new quotation requests.
        </p>
      )}
      <label>
        Request status{" "}
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All requests</option>
          {[
            "AWAITING_REVIEW",
            "UNDER_REVIEW",
            "QUOTATION_AVAILABLE",
            "AWAITING_PAYMENT",
            "PAID",
            "PROCESSING",
            "PRINTED",
            "DISPATCHED",
            "DELIVERED",
          ].map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <button className="ops-link" onClick={remote.reload}>
        Refresh requests
      </button>
      <Remote state={remote}>
        <div className="ops-table-scroll" role="region" aria-label="Customized agreement requests table. Use arrow keys to scroll." tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Customer / Mobile</th>
                <th>Submitted document</th>
                <th>Submitted</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {remote.data?.requests.map((a) => (
                <tr key={a.id}>
                  <td>{a.referenceNumber}</td>
                  <td>
                    {a.customer.fullName}
                    <br />
                    {a.customizedDetails?.contactMobile ||
                      "Contact not supplied"}
                  </td>
                  <td>
                    {a.customizedDetails?.sourceDocument?.originalFilename ||
                      "Document unavailable"}
                  </td>
                  <td>{dateTime(a.submittedAt)}</td>
                  <td>
                    <Badge
                      value={
                        a.displayStatus ||
                        a.customizedDetails?.reviewStatus ||
                        (scope === "history"
                          ? "HISTORICAL_RECORD"
                          : "AWAITING_REVIEW")
                      }
                    />
                  </td>
                  <td>
                    <a data-route href={`/admin/customized-requests/${a.id}`}>
                      Review request
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {remote.data?.requests.length === 0 && (
          <p>No requests match this filter.</p>
        )}
        {remote.data && (
          <Pager
            page={page}
            pagination={remote.data.pagination}
            onPage={setPage}
          />
        )}
      </Remote>
    </section>
  );
}
export function CustomizedRequest({ agreementId }) {
  const remote = useApi(
      `/admin/customized-requests/${agreementId}`,
      adminRequest,
    ),
    a = remote.data?.request,
    d = a?.customizedDetails;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function publish(e) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget),
      value = form.get("price");
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
      setError("Enter a valid price with at most two decimal places.");
      return;
    }
    const [r, p = ""] = value.split(".");
    if (
      !window.confirm(
        "Publish this quotation, excluding courier charges, to the customer?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await adminRequest(
        `/admin/customized-requests/${agreementId}/quotation`,
        {
          method: "POST",
          body: {
            expectedVersion: d.quotationVersion,
            amountPaise: Number(r) * 100 + Number(p.padEnd(2, "0")),
            notes: form.get("notes"),
            contacted: form.get("contacted") === "on",
          },
        },
      );
      setSuccess("Quotation published. The customer can now review it.");
      remote.reload();
    } catch (e) {
      setError([e.message, ...Object.values(e.fields || {})].join(" "));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="admin-main">
      <a data-route href="/admin/dashboard?panel=orders">
        Back to Orders
      </a>
      <h1>Customized Agreement Request</h1>
      <Feedback error={error} success={success} />
      {a?.legacyRecord && (
        <p className="ops-note">
          Historical customized agreement. This is not a newly submitted
          quotation request. Review its original document and payment history
          before making any changes.
        </p>
      )}
      <Remote state={remote}>
        {a && (
          <>
            <section className="ops-card">
              <h2>Customer Contact Details</h2>
              <Pairs
                rows={[
                  ["Customer", a.customer.fullName],
                  ["Request reference", a.referenceNumber],
                  ["Submitted", dateTime(a.submittedAt)],
                  [
                    "Mobile",
                    d?.contactMobile ? (
                      <a href={`tel:${d.contactMobile}`}>{d.contactMobile}</a>
                    ) : (
                      "Not supplied (legacy request)"
                    ),
                  ],
                  ["Email", d?.contactEmail || "Not supplied"],
                  [
                    "Status",
                    a.displayStatus || d?.reviewStatus || "HISTORICAL_RECORD",
                  ],
                ]}
              />
              {a.order && (
                <a data-route href={`/admin/orders/${a.order.id}`}>
                  View fulfillment order
                </a>
              )}
            </section>
            <section className="ops-card">
              <h2>Submitted Document</h2>
              <p>
                {d?.sourceDocument?.originalFilename || "Document unavailable"}
              </p>
              <p>{d?.description || "No additional instructions."}</p>
              {d?.sourceDocumentError && (
                <Feedback error={d.sourceDocumentError} />
              )}
              {d?.sourceDocument && (
                <button
                  className="ops-secondary"
                  onClick={async () => {
                    try {
                      saveBlob(
                        await adminRequest(
                          `/admin/customized-requests/${agreementId}/source`,
                          { binary: true },
                        ),
                        d.sourceDocument.originalFilename,
                      );
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  Download submitted document
                </button>
              )}
            </section>
            <section className="ops-card">
              <h2>Customized Agreement Quotation</h2>
              {a.paymentLocked && (
                <p className="ops-note">
                  Quotation changes are locked by the recorded payment or
                  existing Razorpay order. Check Payment Status to reconcile
                  gateway state; the customer can resume the saved checkout if
                  it remains payable.
                </p>
              )}
              {a.order && (
                <div className="ops-note">
                  <p>
                    Payment history for this request:{" "}
                    {a.order.payments?.length || 0} local attempt(s). A local
                    unpaid order without a Razorpay ID does not lock the first
                    quotation.
                  </p>
                  <button
                    className="ops-secondary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        const { reconciliation } = await adminRequest(
                          `/admin/customized-requests/${agreementId}/reconcile-payment`,
                          { method: "POST" },
                        );
                        setSuccess(reconciliation.message);
                        remote.reload();
                      } catch (e) {
                        setError(
                          e.code === "PAYMENT_RECONCILIATION_UNAVAILABLE"
                            ? "Razorpay status could not be verified. Check the payment account/test-mode configuration or contact support. The saved amount and payment lock remain unchanged."
                            : e.message,
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Check Payment Status
                  </button>
                </div>
              )}
              <p>
                Review the submitted document and confirm the customer's
                requirements before setting the final agreement price. Include
                all required stamp paper and preparation services in this price.
                Courier is added separately.
              </p>
              <Pairs
                rows={[
                  [
                    "Current quotation",
                    d?.quotationAmount
                      ? money(d.quotationAmount)
                      : "Not published",
                  ],
                  ["Published", dateTime(d?.quotationPublishedAt)],
                  ["Last updated administrator", a.quotationAdmin || "-"],
                  ["Version", d?.quotationVersion || 0],
                ]}
              />
              {!a.order?.paidAt && !d?.quotationVersion && (
                <button
                  className="ops-link"
                  onClick={async () => {
                    try {
                      await adminRequest(
                        `/admin/customized-requests/${agreementId}/review`,
                        { method: "POST" },
                      );
                      remote.reload();
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  Mark Under Review
                </button>
              )}
              {!a.order?.paidAt && (
                <form
                  key={d?.quotationVersion}
                  className="quotation-form"
                  onSubmit={publish}
                >
                  <label>
                    Agreement preparation price (INR, excluding courier)
                    <input
                      name="price"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="9999999.99"
                      required
                      defaultValue={d?.quotationAmount || ""}
                    />
                  </label>
                  <label>
                    Quotation notes (optional)
                    <textarea
                      name="notes"
                      maxLength="1000"
                      rows="3"
                      defaultValue={d?.quotationNotes || ""}
                    />
                  </label>
                  <label>
                    <input name="contacted" type="checkbox" required /> I
                    contacted the customer and confirmed their requirements.
                  </label>
                  <button
                    disabled={busy || a.paymentLocked}
                    className="ops-primary"
                  >
                    {busy ? "Publishing…" : "Publish Quotation"}
                  </button>
                </form>
              )}
            </section>
            <section className="ops-card">
              <h2>Quotation revision history</h2>
              {a.revisions.length ? (
                a.revisions.map((r, i) => (
                  <p key={i}>
                    {dateTime(r.createdAt)} ·{" "}
                    {r.metadata.previousAmount
                      ? money(r.metadata.previousAmount)
                      : "Initial quotation"}{" "}
                    → {money(r.metadata.amount)} · Version {r.metadata.version}
                  </p>
                ))
              ) : (
                <p>No published quotations.</p>
              )}
            </section>
          </>
        )}
      </Remote>
    </main>
  );
}
