import React, { useEffect, useRef, useState } from "react";
import { Shell, useProfile } from "./Pages.jsx";
import { request } from "./api.js";
import {
  currency,
  dateLabel,
  modes,
  monthLabel,
  paise,
  receiptFilename,
  receiptMonths,
  saveReceiptPdf,
  today,
  validateReceipt,
} from "./rent-receipt-utils.js";
import "./rent-receipts.css";
import { randomUuid } from "../shared/random-uuid.js";

const blank = (email) => ({
  tenantName: "",
  tenantMobile: "",
  ownerName: "",
  ownerMobile: "",
  ownerPan: "",
  ownerAddress: "",
  propertyAddress: "",
  monthlyRent: "",
  startDate: "",
  endDate: "",
  email: email || "",
  language: "ENGLISH",
  confirmation: false,
});
const endpoint = "/rent-receipts";
export default function RentReceipts() {
  const customer = useProfile();
  const [form, setForm] = useState(() => blank()),
    [payments, setPayments] = useState([]),
    [commonMode, setCommonMode] = useState("Cash");
  const [source, setSource] = useState("manual"),
    [agreementId, setAgreementId] = useState(""),
    [agreements, setAgreements] = useState(null),
    [agreementError, setAgreementError] = useState("");
  const [errors, setErrors] = useState({}),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [preview, setPreview] = useState(null);
  const [history, setHistory] = useState(null),
    [historyError, setHistoryError] = useState(""),
    [historyPage, setHistoryPage] = useState(1),
    [revision, setRevision] = useState(0);
  const key = useRef(null),
    locked = useRef(false),
    emailInitialized = useRef(false),
    previewRef = useRef(null);
  if (!key.current) key.current = randomUuid();
  useEffect(() => {
    if (customer && !emailInitialized.current) {
      emailInitialized.current = true;
      setForm((f) => ({ ...f, email: f.email || customer.email || "" }));
    }
  }, [customer]);
  useEffect(() => {
    const c = new AbortController();
    setHistoryError("");
    setHistory(null);
    request(`${endpoint}?page=${historyPage}`, { signal: c.signal })
      .then(setHistory)
      .catch((e) => {
        if (!c.signal.aborted) setHistoryError(e.message);
      });
    return () => c.abort();
  }, [historyPage, revision]);
  async function loadAgreements() {
    setAgreementError("");
    try {
      const d = await request(`${endpoint}/agreements`);
      setAgreements(d.agreements);
    } catch (e) {
      setAgreementError(e.message);
    }
  }
  useEffect(() => {
    if (source === "existing" && agreements === null) loadAgreements();
  }, [source]);
  function changed() {
    key.current = randomUuid();
    setPreview(null);
    setErrors({});
    setError("");
  }
  function update(name, value) {
    changed();
    setForm((f) => ({
      ...f,
      [name]: value,
      ...(name !== "confirmation" ? { confirmation: false } : {}),
    }));
    if (name === "startDate" || name === "endDate") {
      const months = receiptMonths(
        name === "startDate" ? value : form.startDate,
        name === "endDate" ? value : form.endDate,
      );
      // Changing the rental period requires fresh confirmation of actual payments.
      setPayments(
        months.map((m) => ({
          month: m.month,
          confirmed: false,
          amount: "",
          paymentDate: "",
          mode: commonMode,
        })),
      );
    }
  }
  function payment(i, name, value) {
    changed();
    setForm((f) => ({ ...f, confirmation: false }));
    setPayments((rows) =>
      rows.map((r, j) => (j === i ? { ...r, [name]: value } : r)),
    );
  }
  function autofill(id) {
    changed();
    setAgreementId(id);
    const a = agreements?.find((a) => a.id === id);
    if (a)
      setForm((f) => ({
        ...f,
        ...Object.fromEntries(
          [
            "tenantName",
            "tenantMobile",
            "ownerName",
            "ownerMobile",
            "ownerAddress",
            "propertyAddress",
            "monthlyRent",
          ].map((k) => [k, a[k] || ""]),
        ),
        confirmation: false,
      }));
  }
  async function operation(name, fn) {
    if (locked.current) return;
    locked.current = true;
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      if (e.fields) setErrors(e.fields);
    } finally {
      locked.current = false;
      setBusy("");
    }
  }
  async function view(id) {
    const data = await request(`${endpoint}/${id}/preview`);
    setPreview(data);
    window.setTimeout(
      () =>
        previewRef.current?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start",
        }),
      50,
    );
  }
  async function generate(event) {
    event.preventDefault();
    const issues = validateReceipt(form, payments);
    setErrors(issues);
    if (Object.keys(issues).length) {
      window.setTimeout(
        () =>
          document
            .querySelector(".rr-error")
            ?.scrollIntoView({ block: "center" }),
        0,
      );
      return;
    }
    await operation("Generating receipts…", async () => {
      const { batch } = await request(endpoint, {
        method: "POST",
        body: {
          ...form,
          payments,
          requestKey: key.current,
          ...(source === "existing" && agreementId ? { agreementId } : {}),
        },
      });
      setHistoryPage(1);
      setRevision((v) => v + 1);
      await view(batch.id);
    });
  }
  async function download(batch, receipt) {
    await operation("Preparing PDF…", async () => {
      const blob = await request(
        `${endpoint}/${batch.id}/pdf${receipt ? `?month=${receipt.month}` : ""}`,
        { binary: true },
      );
      await saveReceiptPdf(blob, receiptFilename(batch, receipt));
    });
  }
  const months = receiptMonths(form.startDate, form.endDate),
    confirmed = payments.filter((p) => p.confirmed),
    total = confirmed.reduce((s, p) => s + paise(p.amount), 0);
  const err = (name) =>
    errors[name] ? (
      <small className="rr-error" role="alert" id={`rr-error-${name}`}>
        {errors[name]}
      </small>
    ) : null;
  function field(
    name,
    label,
    placeholder,
    type = "text",
    optional = false,
    note = "",
  ) {
    return (
      <label
        className={`rr-field ${type === "textarea" ? "rr-wide" : ""}`}
        htmlFor={`rr-${name}`}
      >
        <span>
          {label}
          {optional ? " (optional)" : " *"}
        </span>
        {type === "textarea" ? (
          <textarea
            id={`rr-${name}`}
            rows={3}
            maxLength={1000}
            value={form[name]}
            placeholder={placeholder}
            onChange={(e) => update(name, e.target.value)}
            aria-invalid={!!errors[name]}
            aria-describedby={errors[name] ? `rr-error-${name}` : undefined}
          />
        ) : (
          <input
            id={`rr-${name}`}
            type={type}
            value={form[name]}
            placeholder={placeholder}
            maxLength={
              name === "ownerPan"
                ? 10
                : type === "tel"
                  ? 16
                  : type === "email"
                    ? 254
                    : 200
            }
            min={
              type === "number"
                ? "0.01"
                : type === "date"
                  ? "1900-01-01"
                  : undefined
            }
            max={
              type === "number"
                ? "99999999.99"
                : type === "date"
                  ? "2100-12-31"
                  : undefined
            }
            step={type === "number" ? "0.01" : undefined}
            onChange={(e) =>
              update(
                name,
                name === "ownerPan"
                  ? e.target.value.toUpperCase()
                  : e.target.value,
              )
            }
            aria-invalid={!!errors[name]}
            aria-describedby={errors[name] ? `rr-error-${name}` : undefined}
          />
        )}
        {note && <small>{note}</small>}
        {err(name)}
      </label>
    );
  }
  return (
    <Shell customer={customer}>
      <main className="customer-main rr-main">
        <header className="rr-intro">
          <div className="eyebrow">
            CUSTOMER WORKSPACE · FREE DIGITAL RECEIPTS
          </div>
          <h1>Create Rent Receipts</h1>
          <p>
            Generate monthly rent receipts for your rental payments. Enter the
            required details, preview your receipts and download them as a PDF.
          </p>
          <p>
            Rent receipts can be used to maintain rental payment records and
            support applicable HRA claims.
          </p>
        </header>
        <div className="rr-tabs">
          <a href="#rr-form">Create Receipts</a>
          <a href="#rr-history">My Rent Receipts</a>
        </div>
        {error && (
          <div role="alert" className="rr-error-box">
            {error}{" "}
            <span>
              Please retry the action. Your entered details are preserved.
            </span>
          </div>
        )}
        <form id="rr-form" noValidate onSubmit={generate} className="rr-panel">
          <fieldset disabled={!!busy}>
            <section>
              <h2>Use Existing Agreement Details</h2>
              <div className="rr-source">
                <label>
                  <input
                    type="radio"
                    name="source"
                    checked={source === "manual"}
                    onChange={() => {
                      changed();
                      setSource("manual");
                      setAgreementId("");
                    }}
                  />{" "}
                  Enter details manually
                </label>
                <label>
                  <input
                    type="radio"
                    name="source"
                    checked={source === "existing"}
                    onChange={() => {
                      changed();
                      setSource("existing");
                    }}
                  />{" "}
                  Use details from an existing agreement
                </label>
              </div>
              {source === "existing" && (
                <>
                  <label className="rr-field">
                    <span>Rental agreement</span>
                    <select
                      value={agreementId}
                      onChange={(e) => autofill(e.target.value)}
                    >
                      <option value="">Select an agreement</option>
                      {agreements?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.referenceNumber} — {a.tenantName}
                        </option>
                      ))}
                    </select>
                  </label>
                  {agreements?.length === 0 && (
                    <p>
                      No eligible rental agreements found. You can enter details
                      manually.
                    </p>
                  )}
                  {agreements === null && !agreementError && (
                    <p role="status">Loading agreements…</p>
                  )}
                  {agreementError && (
                    <p role="alert">
                      {agreementError}{" "}
                      <button type="button" onClick={loadAgreements}>
                        Retry
                      </button>
                    </p>
                  )}
                  <p>
                    Available details are copied into this form. Edits will not
                    change your agreement.
                  </p>
                </>
              )}
            </section>
            <section>
              <h2>Tenant Details</h2>
              <div className="rr-grid">
                {field(
                  "tenantName",
                  "Tenant Full Name",
                  "Enter tenant's full name",
                )}
                {field(
                  "tenantMobile",
                  "Tenant Mobile Number",
                  "Enter tenant's mobile number",
                  "tel",
                  true,
                )}
              </div>
            </section>
            <section>
              <h2>Owner / Landlord Details</h2>
              <div className="rr-grid">
                {field(
                  "ownerName",
                  "Owner Full Name",
                  "Enter owner's full name",
                )}
                {field(
                  "ownerMobile",
                  "Owner Mobile Number",
                  "Enter owner's mobile number",
                  "tel",
                  true,
                )}
                {field(
                  "ownerPan",
                  "Owner PAN Number",
                  "Enter owner's PAN number",
                  "text",
                  true,
                  "Landlord PAN may be required for certain HRA claims, depending on applicable tax rules and employer requirements. Format validation does not verify PAN authenticity.",
                )}
                {field(
                  "ownerAddress",
                  "Owner Address",
                  "Enter owner's complete address",
                  "textarea",
                )}
              </div>
            </section>
            <section>
              <h2>Rental Property Details</h2>
              <div className="rr-grid">
                {field(
                  "propertyAddress",
                  "Rented Property Address",
                  "Enter the complete rented property address",
                  "textarea",
                )}
                {field(
                  "monthlyRent",
                  "Monthly Rent Amount (₹)",
                  "15000.00",
                  "number",
                )}
              </div>
            </section>
            <section>
              <h2>Receipt Period</h2>
              <p>Select up to 12 calendar months per batch.</p>
              <div className="rr-grid">
                {field("startDate", "Receipt Start Date", "", "date")}
                {field("endDate", "Receipt End Date", "", "date")}
              </div>
            </section>
            <section>
              <h2>Payment Details</h2>
              <p>
                Enter the actual payment date and amount for each month. Select
                only payments that have been made. For partial months, confirm
                the actual amount paid; no automatic proration is applied.
              </p>
              <div className="rr-common">
                <label className="rr-field">
                  <span>Common payment mode</span>
                  <select
                    value={commonMode}
                    onChange={(e) => setCommonMode(e.target.value)}
                  >
                    {modes.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="customer-button secondary"
                  onClick={() => {
                    changed();
                    setForm((f) => ({ ...f, confirmation: false }));
                    setPayments((p) =>
                      p.map((r) => ({ ...r, mode: commonMode })),
                    );
                  }}
                >
                  Apply to all months
                </button>
              </div>
              {months.length ? (
                <div
                  className="rr-payments"
                  role="group"
                  aria-label="Monthly payments"
                >
                  {payments.map((p, i) => (
                    <div className="rr-payment" key={p.month}>
                      <div>
                        <strong>{monthLabel(p.month)}</strong>
                        <small>
                          {dateLabel(months[i].start)} –{" "}
                          {dateLabel(months[i].end)}
                          {months[i].partial ? " · Partial month" : ""}
                        </small>
                        <label className="rr-check">
                          <input
                            type="checkbox"
                            checked={p.confirmed}
                            onChange={(e) =>
                              payment(i, "confirmed", e.target.checked)
                            }
                            aria-label={`Confirm ${monthLabel(p.month)} payment`}
                          />{" "}
                          Payment made
                        </label>
                        {err(`payments.${i}.confirmed`)}
                      </div>
                      <label className="rr-field">
                        <span>Payment date</span>
                        <input
                          type="date"
                          max={today()}
                          value={p.paymentDate}
                          onChange={(e) =>
                            payment(i, "paymentDate", e.target.value)
                          }
                          aria-label={`${monthLabel(p.month)} payment date`}
                        />
                        {err(`payments.${i}.paymentDate`)}
                      </label>
                      <label className="rr-field">
                        <span>Actual amount (₹)</span>
                        <input
                          type="number"
                          min="0.01"
                          max="99999999.99"
                          step="0.01"
                          placeholder="Actual amount paid"
                          value={p.amount}
                          onChange={(e) => payment(i, "amount", e.target.value)}
                          aria-label={`${monthLabel(p.month)} amount`}
                        />
                        {err(`payments.${i}.amount`)}
                      </label>
                      <label className="rr-field">
                        <span>Payment mode</span>
                        <select
                          value={p.mode}
                          onChange={(e) => payment(i, "mode", e.target.value)}
                          aria-label={`${monthLabel(p.month)} payment mode`}
                        >
                          {modes.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                        {err(`payments.${i}.mode`)}
                      </label>
                      {err(`payments.${i}.month`)}
                    </div>
                  ))}
                </div>
              ) : (
                <p>Select a valid receipt period to enter monthly payments.</p>
              )}
              {err("payments")}
            </section>
            <div className="rr-summary" aria-live="polite">
              <span>
                Selected period
                <strong>
                  {months.length
                    ? `${dateLabel(form.startDate)} – ${dateLabel(form.endDate)}`
                    : "Not selected"}
                </strong>
              </span>
              <span>
                Monthly receipts
                <strong>
                  {confirmed.length} confirmed / {months.length} months
                </strong>
              </span>
              <span>
                Monthly rent<strong>{currency(paise(form.monthlyRent))}</strong>
              </span>
              <span>
                Total confirmed rent paid<strong>{currency(total)}</strong>
              </span>
            </div>
            <section>
              <h2>Contact & Receipt Language</h2>
              <div className="rr-grid">
                {field(
                  "email",
                  "Email Address",
                  "Enter your email address",
                  "email",
                  true,
                )}
                <label className="rr-field">
                  <span>Receipt language</span>
                  <select
                    id="rr-language"
                    value={form.language}
                    onChange={(e) => update("language", e.target.value)}
                  >
                    <option value="ENGLISH">English</option>
                    <option value="TAMIL">தமிழ் (Tamil)</option>
                  </select>
                </label>
              </div>
              <p>
                Your PDF downloads directly. Email delivery is not required.
              </p>
            </section>
            <section>
              <label className="rr-check">
                <input
                  id="rr-confirmation"
                  type="checkbox"
                  checked={form.confirmation}
                  onChange={(e) => update("confirmation", e.target.checked)}
                />{" "}
                I confirm that the rent payments selected above have actually
                been made and that the information provided is accurate.
              </label>
              {err("confirmation")}
              <p>
                Generated rent receipts are based on the information provided by
                you. Obtain the landlord's signature or acknowledgement before
                using them as proof of payment.
              </p>
            </section>
            <div className="rr-actions">
              <button
                type="button"
                className="customer-button secondary"
                onClick={() => {
                  changed();
                  setForm(blank(customer?.email));
                  setPayments([]);
                  setSource("manual");
                  setAgreementId("");
                  setCommonMode("Cash");
                }}
              >
                Clear Form
              </button>
              <button className="customer-button" type="submit">
                {busy || "Preview Rent Receipts"}
              </button>
            </div>
          </fieldset>
        </form>
        {busy && (
          <p role="status" className="rr-status">
            {busy}
          </p>
        )}
        {preview && (
          <section
            ref={previewRef}
            className="rr-panel rr-preview"
            aria-label="Rent receipt preview"
          >
            <div className="rr-section-heading">
              <div>
                <h2>Rent Receipt Preview</h2>
                <p>
                  {preview.batch.receiptCount} receipts · Total confirmed rent
                  paid: {currency(paise(preview.batch.totalPaid))}
                </p>
              </div>
              <div className="rr-actions">
                <button
                  type="button"
                  className="customer-button secondary"
                  disabled={!!busy}
                  onClick={() => {
                    setPreview(null);
                    document.getElementById("rr-form").scrollIntoView();
                  }}
                >
                  Return to Form
                </button>
                <button
                  type="button"
                  className="customer-button"
                  disabled={!!busy}
                  onClick={() => download(preview.batch)}
                >
                  Download All Receipts (PDF)
                </button>
              </div>
            </div>
            <p>This preview is rendered from the same PDF used for download.</p>
            {preview.pages.map((p, i) => (
              <div className="rr-document" key={i}>
                <div className="rr-section-heading">
                  <strong>
                    {monthLabel(preview.batch.snapshot.receipts[i].month)}
                  </strong>
                  <button
                    className="customer-button secondary"
                    disabled={!!busy}
                    onClick={() =>
                      download(
                        preview.batch,
                        preview.batch.snapshot.receipts[i],
                      )
                    }
                  >
                    Download Receipt
                  </button>
                </div>
                <img
                  src={p.image}
                  alt={`Rent receipt for ${monthLabel(preview.batch.snapshot.receipts[i].month)}`}
                  width={p.width}
                  height={p.height}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            ))}
          </section>
        )}
        <section id="rr-history" className="rr-panel">
          <h2>My Rent Receipts</h2>
          <p>
            View and download your saved receipts. Original details and receipt
            references are preserved.
          </p>
          {historyError ? (
            <div role="alert">
              {historyError}{" "}
              <button onClick={() => setRevision((v) => v + 1)}>Retry</button>
            </div>
          ) : !history ? (
            <p role="status">Loading receipt history…</p>
          ) : history.batches.length === 0 ? (
            <div className="rr-empty">
              You haven't generated any rent receipts yet. Create your first
              receipt using the form above.
            </div>
          ) : (
            <>
              <div className="rr-table-scroll" role="region" aria-label="Rent receipt history table. Use arrow keys to scroll." tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Generated Date",
                        "Receipt Period",
                        "Tenant Name",
                        "Monthly Rent",
                        "Total Rent Paid",
                        "Receipts",
                        "Action",
                      ].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {history.batches.map((b) => (
                      <tr key={b.id}>
                        <td>
                          {new Date(b.createdAt).toLocaleDateString("en-IN")}
                        </td>
                        <td>
                          {dateLabel(b.startDate)} – {dateLabel(b.endDate)}
                        </td>
                        <td>{b.tenantName}</td>
                        <td>{currency(paise(b.monthlyRent))}</td>
                        <td>{currency(paise(b.totalPaid))}</td>
                        <td>{b.receiptCount}</td>
                        <td>
                          <button
                            disabled={!!busy}
                            onClick={() =>
                              operation("Loading preview…", () => view(b.id))
                            }
                          >
                            View
                          </button>{" "}
                          /{" "}
                          <button disabled={!!busy} onClick={() => download(b)}>
                            Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rr-pagination">
                <button
                  disabled={!!busy || historyPage <= 1}
                  onClick={() => setHistoryPage((p) => p - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {historyPage} of {history.pages}
                </span>
                <button
                  disabled={!!busy || historyPage >= history.pages}
                  onClick={() => setHistoryPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </Shell>
  );
}
