import { Modal } from "../shared/Operations.jsx";
import "../shared/operations.css";
import "./agreement-delete.css";
import { move } from "../auth/Gates.jsx";
import React, { useEffect, useRef, useState } from "react";
import { request, rentalPath, customerLogout } from "./api.js";
import sizes from "./icon-sizes.js";
import AppBrand from "../shared/AppBrand.jsx";
import AgreementSelector from "./AgreementSelector.jsx";
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_HREF,
} from "../shared/support.js";
function openCustomerNotice() {
  const dialog = document.getElementById("customer-notice");
  if (dialog instanceof HTMLDialogElement) dialog.showModal();
}
const formRoute = "/customer/agreements/house-rental";
export function Icon({ name }) {
  const s = sizes[name];
  return (
    <img
      className="customer-icon"
      src={`/assets/customer/${name}.png`}
      alt=""
      width={s.width}
      height={s.height}
    />
  );
}
export function useProfile() {
  const [customer, setCustomer] = useState(null);
  useEffect(() => {
    const c = new AbortController();
    request("/customer/profile", { signal: c.signal })
      .then((d) => setCustomer(d.customer))
      .catch(() => setCustomer(null));
    return () => c.abort();
  }, []);
  return customer;
}
export function Shell({
  children = null,
  rental = false,
  customer,
  workflow = false,
}) {
  return (
    <div className={`customer-app ${rental ? "rental-app" : "dashboard-app"}`}>
      <header className="customer-header">
        <AppBrand
          href={window.location.href}
          onClick={(event) => {
            event.preventDefault();
            window.location.reload();
          }}
          className="customer-brand"
        />
        <nav aria-label="Customer navigation">
          <a
            href="/customer/dashboard"
            data-route
            className={
              window.location.pathname === "/customer/dashboard" &&
              !window.location.hash
                ? "selected"
                : ""
            }
          >
            Home
          </a>
          <a
            href="/customer/dashboard#recent"
            data-route
            className={
              window.location.pathname.includes("/agreements/") ||
              window.location.hash === "#recent"
                ? "selected"
                : ""
            }
          >
            My Agreements
          </a>
          <a
            href="/customer/rent-receipts"
            data-route
            className={
              window.location.pathname.startsWith("/customer/rent-receipts")
                ? "selected"
                : ""
            }
            aria-current={
              window.location.pathname.startsWith("/customer/rent-receipts")
                ? "page"
                : undefined
            }
          >
            Rent Receipt
          </a>
          <a
            href="/customer/orders"
            data-route
            className={
              window.location.pathname.startsWith("/customer/orders")
                ? "selected"
                : ""
            }
          >
            Track Order
          </a>
        </nav>
        <div className="customer-account">
          <div>
            <strong title={customer?.fullName || "Customer"}>{customer?.fullName || "Customer"}</strong>
            {!rental && (
              <small>
                {customer?.mobileVerified
                  ? "Verified Client"
                  : "Customer workspace"}
              </small>
            )}
          </div>
          <button
            type="button"
            className="customer-signout"
            onClick={() => {
              customerLogout().catch(() => {});
            }}
          >
            Sign Out
          </button>
        </div>
      </header>
      {children}
      <dialog id="customer-notice" aria-labelledby="customer-notice-title">
        <h2 id="customer-notice-title">Available in a later release</h2>
        <p>
          This service is not available yet. For assistance, contact{" "}
          <a href={CUSTOMER_SUPPORT_HREF}>{CUSTOMER_SUPPORT_EMAIL}</a>.
        </p>
        <form method="dialog">
          <button className="customer-button">Close</button>
        </form>
      </dialog>
    </div>
  );
}
export function Dashboard() {
  const customer = useProfile();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [drafts, setDrafts] = useState(false),
    [empty, setEmpty] = useState(false),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    request(
      `/agreements?page=${page}&limit=5${drafts ? "&status=DRAFT" : ""}`,
      { signal: controller.signal },
    )
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, drafts, retry]);
  useEffect(() => {
    if (window.location.hash === "#recent")
      document.getElementById("recent")?.scrollIntoView();
  }, []);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteSuccess, setDeleteSuccess] = useState("");
  const deleteLock = useRef(false);
  async function deleteAgreement() {
    if (deleteLock.current || !deleting) return;
    deleteLock.current = true;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await request(`/agreements/${deleting.id}`, { method: "DELETE" });
      setData((current) => ({
        ...current,
        agreements: current.agreements.filter((agreement) => agreement.id !== deleting.id),
        pagination: { ...current.pagination, total: Math.max(0, current.pagination.total - 1) },
      }));
      setDeleting(null);
      setDeleteSuccess("Agreement deleted successfully.");
      setPage((current) => data.agreements.length === 1 && current > 1 ? current - 1 : current);
      setRetry((current) => current + 1);
    } catch (error) {
      setDeleteError(error.message);
    } finally {
      deleteLock.current = false;
      setDeleteBusy(false);
    }
  }
  const notice = () => openCustomerNotice();
  return (
    <Shell customer={customer}>
      <main className="customer-main dashboard-main">
        <section className="customer-welcome">
          <div className="eyebrow">
            <span>WELCOME BACK</span> · {customer?.fullName || "Customer"}
          </div>
          <h1>What would you like to create today?</h1>
          <p>
            Create a rental or lease agreement in a few simple steps. Select an
            instrument to
            <br className="desktop-break" /> begin drafting with full legal
            compliance.
          </p>
        </section>
        <section>
          <div className="section-title">
            <div>
              <h2>Create a New Agreement</h2>
              <p>Choose the type of agreement you want to prepare.</p>
            </div>
            <small>Agreement preparation & delivery</small>
          </div>
          <AgreementSelector />
        </section>
        {deleting && <Modal title="Delete Agreement?" busy={deleteBusy} onClose={() => setDeleting(null)}>
          <div className="agreement-delete-dialog">
            <TrashIcon />
            <p>{deleting.agreementType.name}</p>
            <p>{deleting.referenceNumber}</p>
            <p>Are you sure you want to delete this agreement? This action cannot be undone.</p>
            {deleteError && <p role="alert">{deleteError}</p>}
            <div>
              <button type="button" disabled={deleteBusy} onClick={() => setDeleting(null)}>Cancel</button>
              <button type="button" className="agreement-delete-confirm" disabled={deleteBusy} onClick={deleteAgreement}>
                {deleteBusy && <span className="agreement-delete-spinner" aria-hidden="true" />}
                {deleteBusy ? "Deleting?" : "Delete"}
              </button>
            </div>
          </div>
        </Modal>}
        {deleteSuccess && <p role="status">{deleteSuccess}</p>}
        <section id="recent">
          <div className="section-title recent-title">
            <h2>
              {drafts ? "Draft Agreements" : "My Recent Agreements"}{" "}
              {data && (
                <small className="count">
                  {data.pagination.total} {drafts ? "Drafts" : "Total"}
                </small>
              )}
            </h2>
            <button className="empty-preview" onClick={() => setEmpty(!empty)}>
              <Icon name="1fd68" />
              {empty ? "Show Agreements" : "Preview Empty State"}
            </button>
          </div>
          {drafts && (
            <button
              className="text-action"
              onClick={() => {
                setDrafts(false);
                setPage(1);
              }}
            >
              Show all agreements
            </button>
          )}
          <div className="recent-table">
            <div className="table-head">
              <span>DATE & REF ID</span>
              <span>AGREEMENT & TYPE</span>
              <span>STATUS</span>
              <span>ACTION</span>
            </div>
            {loading ? (
              <p className="table-message" role="status">
                Loading your agreements…
              </p>
            ) : error ? (
              <div className="table-message" role="alert">
                <p>{error}</p>
                <button
                  className="text-action"
                  onClick={() => setRetry((v) => v + 1)}
                >
                  Try again
                </button>
              </div>
            ) : empty || !data?.agreements.length ? (
              <div className="table-message">
                <p>
                  {drafts
                    ? "You have no saved drafts."
                    : "Your agreements will appear here once you create one."}
                </p>
                <a href={formRoute} data-route className="text-action">
                  Create Rental Agreement →
                </a>
              </div>
            ) : (
              data.agreements.map((a) => (
                <div className="table-row" key={a.id}>
                  <div className="agreement-date">
                    {formatDate(a.createdAt)}
                    <small>{a.referenceNumber}</small>
                  </div>
                  <div className="agreement-name">
                    <span className="document-tile">
                      <Icon name="c6979" />
                    </span>
                    <div>
                      <strong>{a.agreementType.name}</strong>
                      <small>
                        {a.agreementType.code === "HOUSE_RENTAL"
                          ? "House Rental"
                          : a.agreementType.name}
                      </small>
                    </div>
                  </div>
                  <div>
                    <span
                      className={`status-badge ${a.status === "DRAFT" ? "draft" : ""}`}
                    >
                      •{" "}
                      {(a.displayStatus || a.status)
                        .replaceAll("_", " ")
                        .toLowerCase()}
                    </span>
                  </div>
                  <div>
                    <a
                      href={
                        a.isPaid && a.order
                          ? `/customer/orders/${a.order.id}`
                          : `/customer/agreements/${{ HOUSE_RENTAL: "house-rental", LEASE: "lease", SHOP_RENTAL: "shop-rental", SHOP_LEASE: "shop-lease", CUSTOMIZED_LEGAL: "customized-legal" }[a.agreementType.code]}/${a.id}${a.status === "DRAFT" ? "" : a.agreementType.code === "CUSTOMIZED_LEGAL" ? "/confirmation" : "/preview"}`
                      }
                      data-route
                      className="text-action"
                    >
                      {a.status === "DRAFT"
                        ? "Continue"
                        : a.customizedDetails?.quotationAmount && !a.isPaid
                          ? "View Quotation"
                          : "View"}{" "}
                      <Icon name="49911" />
                    </a>
                    {a.canDelete && !a.isPaid && <button type="button" className="agreement-delete-action"
                      onClick={() => { setDeleteError(""); setDeleteSuccess(""); setDeleting(a); }}>
                      <TrashIcon /> Delete
                    </button>}
                  </div>
                </div>
              ))
            )}
          </div>
          {data?.pagination.totalPages > 1 && (
            <div className="pagination">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {data.pagination.totalPages}
              </span>
              <button
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </section>
        <section>
          <h2>Quick Actions</h2>
          <div className="quick-actions">
            {[
              [
                "43894",
                "Track Order",
                "Enter reference ID or consignment number to check real-time courier and notary dispatch.",
              ],
              [
                "c2fe8",
                "Draft Agreements",
                "Continue saved in-progress agreements, edit customized tenant clauses, or verify draft terms.",
              ],
            ].map(([icon, title, description], i) => (
              <button
                className="quick-card"
                key={title}
                onClick={
                  i === 1
                    ? () => {
                        setDrafts(true);
                        setPage(1);
                        setEmpty(false);
                        document.getElementById("recent").scrollIntoView();
                      }
                    : () => move("/customer/orders")
                }
              >
                <span>
                  <Icon name={icon} />
                  <strong>{title}</strong>
                  <Icon name="287d9" />
                </span>
                <p>{description}</p>
              </button>
            ))}
          </div>
        </section>
        <section className="customer-support">
          <div>
            <span className="support-icon">
              <Icon name="adc12" />
            </span>
            <div>
              <h3>
                Need help? <small>• Dedicated Legal Support</small>
              </h3>
              <p>
                Contact NetTimeSystems for assistance with your agreement
                <br className="desktop-break" /> customization or delivery
                schedule.
              </p>
            </div>
          </div>
          <div className="support-contact">
            <a href={CUSTOMER_SUPPORT_HREF}>
              <Icon name="2b921" /> {CUSTOMER_SUPPORT_EMAIL}
            </a>
            <a className="customer-button pale" href={CUSTOMER_SUPPORT_HREF}>
              Contact Support
            </a>
          </div>
        </section>
      </main>
    </Shell>
  );
}
function formatDate(value) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
}
const fields = [
  ["propertyAddress", "Property address", "textarea", 500, 1],
  ["propertyType", "Property type", "select", 100, 1],
  ["landlordName", "Owner name", "text", 200, 2],
  ["landlordContact", "Owner contact (mobile or email)", "text", 20, 2],
  ["tenantName", "Tenant name", "text", 200, 3],
  ["tenantContact", "Tenant contact (mobile or email)", "text", 20, 3],
  ["monthlyRent", "Monthly rent (₹)", "number", null, 4],
  ["securityDeposit", "Security advance (₹)", "number", null, 4],
  ["leasePeriodMonths", "Duration (months)", "number", null, 4],
  ["startDate", "Start date", "date", null, 4],
  ["endDate", "End date", "date", null, 4],
];
const steps = [
  ["Agreement", "Type & Language"],
  ["Property", "Premises & Address"],
  ["Owner", "Lessor & Parentage"],
  ["Tenant", "Lessee & Parentage"],
  ["Rental Terms", "Rent, Advance & Dates"],
  ["Additional Details", "Charges, Notice & Witnesses"],
  ["Review", "Full Verification"],
];
const initial = Object.fromEntries(fields.map(([key]) => [key, ""]));
export function RentalForm({ agreementId }) {
  const customer = useProfile();
  const [values, setValues] = useState(initial),
    [agreement, setAgreement] = useState(null),
    [step, setStep] = useState(6),
    [confirmed, setConfirmed] = useState(false),
    [errors, setErrors] = useState({}),
    [message, setMessage] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(!!agreementId),
    [loadFailed, setLoadFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const id = useRef(agreementId),
    lock = useRef(false),
    original = useRef(initial),
    extraTerms = useRef(undefined),
    panel = useRef(null);
  const readOnly = agreement && agreement.status !== "DRAFT";
  useEffect(() => {
    if (!agreementId) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    setMessage("");
    request(`${rentalPath}/${encodeURIComponent(agreementId)}`, {
      signal: controller.signal,
    })
      .then(({ agreement: a }) => {
        const d = a.houseRentalDetails || {};
        const v = Object.fromEntries(
          fields.map(([key, , type]) => [
            key,
            d[key] == null
              ? ""
              : type === "date"
                ? d[key].slice(0, 10)
                : String(d[key]),
          ]),
        );
        setAgreement(a);
        setValues(v);
        original.current = v;
        extraTerms.current = d.additionalTerms;
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setMessage(e.message);
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [agreementId, retry]);
  function chooseStep(n) {
    setStep(n);
    setTimeout(() => panel.current?.focus(), 0);
  }
  function validate(complete) {
    const found = {};
    fields.forEach(([key, label, type, max]) => {
      const v = values[key];
      if (complete && !v.trim()) found[key] = `${label} is required.`;
      if (max && v.length > max) found[key] = `Use ${max} characters or fewer.`;
      if (
        v &&
        type === "number" &&
        (!Number.isFinite(Number(v)) || Number(v) < 0)
      )
        found[key] = "Enter a non-negative amount.";
      if (
        v &&
        key === "leasePeriodMonths" &&
        (!Number.isInteger(Number(v)) || Number(v) <= 0)
      )
        found[key] = "Enter a positive whole number of months.";
      if (complete && key === "monthlyRent" && v && Number(v) <= 0)
        found[key] = "Monthly rent must be greater than zero.";
    });
    return found;
  }
  async function save(complete = false) {
    if (lock.current || readOnly || loadFailed || loading) return;
    setMessage("");
    setSuccess("");
    const found = validate(complete);
    if (Object.keys(found).length) {
      setErrors(found);
      chooseStep(fields.find((f) => f[0] === Object.keys(found)[0])[4]);
      setMessage("Please correct the highlighted fields.");
      return;
    }
    if (complete && !confirmed) {
      setMessage("Confirm the particulars before proceeding.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const payload = {};
      for (const [key, , type] of fields) {
        const value = values[key];
        // The API does not accept null to clear numeric/date values. Do not silently retain an old value.
        if (
          value === "" &&
          original.current[key] !== "" &&
          (type === "date" || type === "number")
        )
          throw new Error(
            `Enter a replacement for ${fields.find((f) => f[0] === key)[1]}; saved dates and amounts cannot be cleared.`,
          );
        if (
          value !== "" ||
          type === "text" ||
          type === "textarea" ||
          type === "select"
        )
          payload[key] =
            type === "number"
              ? Number(value)
              : type === "date"
                ? `${value}T00:00:00.000Z`
                : value;
      }
      if (extraTerms.current != null)
        payload.additionalTerms = extraTerms.current;
      const result = await request(
        id.current ? `${rentalPath}/${id.current}` : rentalPath,
        { method: id.current ? "PATCH" : "POST", body: payload },
      );
      id.current = result.agreement.id;
      setAgreement(result.agreement);
      original.current = { ...values };
      // Keep this mounted form and its entered values when assigning the new draft URL.
      window.history.replaceState({}, "", `${formRoute}/${id.current}`);
      if (complete) {
        const submitted = await request(
          `${rentalPath}/${id.current}/complete`,
          { method: "POST" },
        );
        setAgreement(submitted.agreement);
        window.history.pushState({}, "", `${formRoute}/${id.current}/preview`);
        window.dispatchEvent(new Event("app:navigate"));
        setSuccess(
          `Agreement ${submitted.agreement.referenceNumber} submitted successfully.`,
        );
      } else
        setSuccess(
          `Draft ${result.agreement.referenceNumber} saved. You can continue editing or return to it from My Agreements.`,
        );
    } catch (e) {
      setMessage(e.message);
      setErrors(e.fields || {});
      const first = fields.find((f) => Object.hasOwn(e.fields || {}, f[0]));
      if (first) chooseStep(first[4]);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const money = (v) =>
    v === ""
      ? "—"
      : new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        }).format(Number(v));
  const rows = [
    [
      "1. AGREEMENT PARTICULARS",
      "House Rental Agreement (Residential Use)",
      "Language: English Template",
      0,
    ],
    [
      "Schedule of Premises",
      values.propertyAddress || "Property address not entered",
      values.propertyType,
      1,
    ],
    [
      "3. LESSOR (OWNER) PARTICULARS",
      values.landlordName || "Owner name not entered",
      values.landlordContact || "Contact not entered",
      2,
    ],
    [
      "4. LESSEE (TENANT) PARTICULARS",
      values.tenantName || "Tenant name not entered",
      values.tenantContact || "Contact not entered",
      3,
    ],
    [
      "5. FINANCIAL COVENANTS & DATES",
      `${money(values.monthlyRent)} / month | Deposit: ${money(values.securityDeposit)}`,
      `Term: ${values.leasePeriodMonths || "—"} Months (${formatDate(values.startDate)} to ${formatDate(values.endDate)})`,
      4,
    ],
    [
      "6. ADDITIONAL RESPONSIBILITIES & NOTICE",
      "No additional structured details available",
      "Additional responsibilities and notice are not collected in this release.",
      5,
    ],
  ];
  const summary = [
    ["Type:", "House Rental Agreement"],
    ["Usage:", "Residential"],
    ["Language:", "English"],
    ["Property:", values.propertyAddress || "—"],
    ["Owner:", values.landlordName || "—"],
    ["Tenant:", values.tenantName || "—"],
    ["Start Date:", formatDate(values.startDate)],
    [
      "Duration:",
      values.leasePeriodMonths ? `${values.leasePeriodMonths} Months` : "—",
    ],
    [
      "Monthly Rent:",
      values.monthlyRent ? `${money(values.monthlyRent)} / mo` : "—",
    ],
    ["Security Advance:", money(values.securityDeposit)],
    ["Notice Period:", "Not specified"],
    ["Electricity:", "Not specified"],
    ["Property Tax:", "Not specified"],
  ];
  return (
    <Shell rental customer={customer}>
      <main className="customer-main rental-main">
        <div className="rental-context">
          <div>
            <div className="eyebrow">
              RESIDENTIAL DEED ENGROSSMENT ·{" "}
              <span>State E-Stamp & Judicial Ready</span>
            </div>
            <div className="rental-heading">
              <h1>Create Your House Rental Agreement</h1>
              <span className="rental-type">
                {"●"} House Rental <span>| Residential</span>
              </span>
            </div>
            <p>
              Enter the required variable terms below to prepare and preview
              your residential house rental agreement. All
              <br className="desktop-break" /> statutory covenants are compiled
              under state stamp regulations.
            </p>
          </div>
          <span className="compliance">
            <Icon name="76a11" />
            Model Tenancy Act Compliant
          </span>
        </div>
        <nav className="rental-steps" aria-label="Agreement sections">
          {steps.map(([title, subtitle], i) => (
            <button
              key={title}
              onClick={() => chooseStep(i)}
              aria-current={step === i ? "step" : undefined}
              className={step === i ? "current" : ""}
            >
              <span>
                <b className={i < step ? "done" : ""}>
                  {i < step ? "✓" : i + 1}
                </b>
                <strong>{title}</strong>
              </span>
              <small>{subtitle}</small>
            </button>
          ))}
        </nav>
        {loading && (
          <div className="feedback" role="status">
            Loading your agreement…
          </div>
        )}
        {message && (
          <div className="feedback error" role="alert">
            {message}
            {loadFailed && (
              <button onClick={() => setRetry((r) => r + 1)}>Try again</button>
            )}
          </div>
        )}
        {success && (
          <div className="feedback success" role="status">
            {success}
          </div>
        )}
        {readOnly && (
          <div className="feedback">
            Status: {agreement.status}. Submitted agreements are read only.{" "}
            <a href="/customer/dashboard" data-route>
              Return to My Agreements →
            </a>
          </div>
        )}
        <form
          className="rental-layout"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(true);
          }}
        >
          <div className="rental-left">
            <section className="rental-panel" ref={panel} tabIndex={-1}>
              <div className="panel-heading">
                <div className="eyebrow">
                  SECTION {String(step + 1).padStart(2, "0")} / 07
                </div>
                <h2>
                  {step === 6
                    ? "Review & Statutory Confirmation"
                    : steps[step][0]}
                </h2>
                <p>
                  {step === 6
                    ? "Review every covenant clause prior to generating stamp duty challan and legal engrossment."
                    : "Enter the details for your house rental agreement. You can save an incomplete draft."}
                </p>
              </div>
              <fieldset disabled={busy || loading || loadFailed || readOnly}>
                {step === 6 ? (
                  <>
                    <div className="review-rows">
                      {rows.map(([label, value, detail, n]) => (
                        <div className="review-row" key={label}>
                          <div>
                            <small>{label}</small>
                            <strong>{value}</strong>
                            {detail && <p>{detail}</p>}
                          </div>
                          <button
                            type="button"
                            className="edit-button"
                            onClick={() => chooseStep(n)}
                            disabled={false}
                          >
                            {readOnly ? "View" : "Edit"}
                          </button>
                        </div>
                      ))}
                    </div>
                    {!readOnly && (
                      <label className="confirmation">
                        <input
                          type="checkbox"
                          checked={confirmed}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                        <span>
                          I confirm that the above particulars represent factual
                          covenants for the House Rental Agreement. I consent to
                          NetTimeSystems dispatching this schedule for judicial
                          stamp printing and Aadhaar eSign verification.
                        </span>
                      </label>
                    )}
                  </>
                ) : step === 0 ? (
                  <div className="form-intro">
                    <h3>House Rental Agreement (Residential Use)</h3>
                    <p>Language: English Template</p>
                    <p>
                      The agreement type is House Rental. Other agreement types
                      and language selection are not available in this release.
                    </p>
                  </div>
                ) : step === 5 ? (
                  <div className="form-intro">
                    <p>
                      Additional notice, utility, parentage and witness details
                      are not collected in this release. Any additional terms
                      already saved with this draft are retained.
                    </p>
                  </div>
                ) : (
                  <div className="rental-fields">
                    {fields
                      .filter((f) => f[4] === step)
                      .map(([key, label, type, max]) => {
                        const props = {
                          id: key,
                          name: key,
                          value: values[key],
                          onChange: (e) => {
                            setValues((v) => ({ ...v, [key]: e.target.value }));
                            setErrors((v) => ({ ...v, [key]: undefined }));
                            setSuccess("");
                          },
                          "aria-invalid": !!errors[key],
                          "aria-describedby": errors[key]
                            ? `${key}-error`
                            : undefined,
                          "aria-required": true,
                          maxLength: max || undefined,
                        };
                        return (
                          <div
                            className={`rental-field ${type === "textarea" ? "wide" : ""}`}
                            key={key}
                          >
                            <label htmlFor={key}>
                              {label} <span>*</span>
                            </label>
                            {type === "textarea" ? (
                              <textarea {...props} rows={4} />
                            ) : type === "select" ? (
                              <select {...props}>
                                <option value="">Select property type</option>
                                {["apartment", "house", "villa", "flat"].map(
                                  (v) => (
                                    <option key={v} value={v}>
                                      {v[0].toUpperCase() + v.slice(1)}
                                    </option>
                                  ),
                                )}
                              </select>
                            ) : (
                              <input
                                {...props}
                                type={type}
                                min={
                                  type === "number"
                                    ? key === "leasePeriodMonths"
                                      ? 1
                                      : 0
                                    : undefined
                                }
                                step={
                                  type === "number"
                                    ? key === "leasePeriodMonths"
                                      ? 1
                                      : "any"
                                    : undefined
                                }
                                autoComplete={
                                  String(key).includes("Contact")
                                    ? "off"
                                    : undefined
                                }
                              />
                            )}
                            {errors[key] && (
                              <p id={`${key}-error`} className="field-error">
                                {errors[key]}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    <p className="field-hint">
                      * Required to submit. Partial drafts can be saved.
                    </p>
                  </div>
                )}
              </fieldset>
            </section>
            <div className="rental-controls">
              {readOnly && (
                <a
                  className="customer-button"
                  href={`${formRoute}/${agreementId}/preview`}
                  data-route
                >
                  Preview &amp; Stamp ?
                </a>
              )}
              <button
                type="button"
                className="back-button"
                disabled={busy || step === 0}
                onClick={() => chooseStep(step - 1)}
              >
                <Icon name="f0880" /> Back
              </button>
              <div>
                {!readOnly && (
                  <button
                    type="button"
                    className="save-draft"
                    disabled={busy || loading || loadFailed}
                    onClick={() => save(false)}
                  >
                    {busy ? "Saving…" : "Save Draft"}
                  </button>
                )}
                {step < 6 ? (
                  <button
                    type="button"
                    className="customer-button"
                    disabled={busy}
                    onClick={() => chooseStep(step + 1)}
                  >
                    Continue {"→"}
                  </button>
                ) : (
                  !readOnly && (
                    <button
                      type="submit"
                      className="customer-button"
                      disabled={busy || loading || loadFailed}
                    >
                      {busy ? "Saving…" : "Proceed to Stamp Execution →"}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
          <aside className="rental-summary">
            <div className="summary-heading">
              <div>
                <div className="eyebrow">LIVE CONTRACT LEDGER</div>
                <h3>Agreement Summary</h3>
              </div>
              <Icon name="113cc" />
            </div>
            <dl>
              {summary.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="summary-seal">
              <strong>
                <Icon name="f4816" />
                Statutory Legal Seal
              </strong>
              <p>
                Legally admissible under Indian Stamp Act 1899 & IT Act 2000
                Section 10A
              </p>
            </div>
          </aside>
        </form>
      </main>
    </Shell>
  );
}


function TrashIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
  </svg>;
}
