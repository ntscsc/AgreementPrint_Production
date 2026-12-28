import { collectionLabels } from "./collection-steps.js";
﻿import React, { useEffect, useRef, useState } from "react";
import { request } from "./api.js";
import { Shell, useProfile, Icon } from "./Pages.jsx";
import { label } from "../shared/Operations.jsx";
import "./workflow.css";
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_HREF,
} from "../shared/support.js";

const config = {
  "house-rental": {
    title: "House Rental Agreement",
    code: "HOUSE_RENTAL",
    detail: "houseRentalDetails",
  },
  lease: { title: "Lease Agreement", code: "LEASE", detail: "leaseDetails" },
  "shop-lease": { title: "Shop Lease Agreement", code: "SHOP_LEASE", detail: "shopLeaseDetails" },
  "shop-rental": {
    title: "Shop Rental Agreement",
    code: "SHOP_RENTAL",
    detail: "shopRentalDetails",
  },
  "customized-legal": {
    title: "Customized Legal Agreement",
    code: "CUSTOMIZED_LEGAL",
    detail: "customizedDetails",
  },
};
const route = (type, id = "", preview = false) =>
  `/customer/agreements/${type}${id ? `/${id}` : ""}${preview ? (type === "customized-legal" ? "/confirmation" : "/preview") : ""}`;
function go(url) {
  window.history.pushState({}, "", url);
  window.dispatchEvent(new Event("app:navigate"));
}
const money = (value) =>
  value == null || value === ""
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
      }).format(Number(value));
const date = (value) => value ? String(value).slice(0, 10).split("-").reverse().join("/") : "—";
function useAgreement(type, id) {
  const [state, setState] = useState({
    loading: Boolean(id),
    agreement: null,
    error: "",
  });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setState({ loading: true, agreement: null, error: "" });
    request(`/agreements/${type}/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then(({ agreement }) =>
        setState({ loading: false, agreement, error: "" }),
      )
      .catch((e) => {
        if (e.name !== "AbortError")
          setState({ loading: false, agreement: null, error: e.message });
      });
    return () => controller.abort();
  }, [type, id, retry]);
  return { ...state, reload: () => setRetry((n) => n + 1) };
}
function Notice({ error, success }) {
  return (
    <>
      {error && (
        <div role="alert" className="flow-error">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="flow-success">
          {success}
        </div>
      )}
    </>
  );
}
function Heading({ title, custom = false, preview = false, unavailable = false }) {
  return (
    <div className="flow-heading">
      <div className="eyebrow">
        {custom
          ? "CUSTOMIZED LEGAL AGREEMENT • VERIFICATION DESK"
          : "AGREEMENT PREPARATION • PREVIEW & STAMP"}
      </div>
      <h1>{title}</h1>
      <p>
        {unavailable ? "Review your draft or contact our team for help." : preview
          ? "Review the details below before you continue."
          : custom
            ? "Upload the document you want NetTimeSystems to prepare. Add any special printing instructions for the legal desk."
            : "Review the particulars below to prepare and preview your agreement. You can save an incomplete draft."}
      </p>
    </div>
  );
}
function Steps({ custom = false, preview = false }) {
  const items = custom
    ? ["Upload Document", "Review & Instructions", "Document Confirmation"]
    : collectionLabels;
  return (
    <ol className="flow-steps" aria-label="Agreement progress">
      {items.map((s, i) => (
        <li
          key={s}
          aria-current={
            i === (preview ? items.length - 1 : custom ? 0 : items.length - 2)
              ? "step"
              : undefined
          }
        >
          <span>{i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}
function Ledger({ title = "Live Contract Ledger", entries, children }) {
  return (
    <aside className="flow-ledger">
      <div className="flow-panel">
        <div className="flow-panel-title">
          <img
            src={
              title.includes("Customized")
                ? "/assets/workflow/custom-ledger.png"
                : "/assets/workflow/ledger.png"
            }
            alt=""
            width={title.includes("Customized") ? 15 : 18}
            height={title.includes("Customized") ? 16.667 : 20}
          />
          <h2>{title}</h2>
        </div>
        <dl>
          {entries.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v || "—"}</dd>
            </div>
          ))}
        </dl>
        {children}
      </div>
      <div className="flow-assistance">
        <strong>Need help with your agreement?</strong>
        <p>
          <a href={CUSTOMER_SUPPORT_HREF}>
            Contact the NetTimeSystems support desk ({CUSTOMER_SUPPORT_EMAIL})
          </a>
        </p>
      </div>
    </aside>
  );
}
function Field({ field, value, onChange, error, disabled }) {
  const [name, label, type = "text", max] = field;
  const props = {
    id: `field-${name}`,
    name,
    value: value ?? "",
    onChange: (e) => onChange(name, e.target.value),
    disabled,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `error-${name}` : undefined,
  };
  return (
    <div className={`flow-field ${type === "textarea" ? "wide" : ""}`}>
      <label htmlFor={props.id}>{label}</label>
      {type === "textarea" ? (
        <textarea {...props} maxLength={max} rows={3} />
      ) : (
        <input
          {...props}
          type={type}
          maxLength={type === "text" ? max : undefined}
          min={type === "number" ? 0 : undefined}
          step={
            type === "number"
              ? name.includes("Period")
                ? 1
                : "0.01"
              : undefined
          }
        />
      )}
      {error && (
        <p id={`error-${name}`} className="flow-field-error">
          {error}
        </p>
      )}
    </div>
  );
}
function sectionsFor(type) {
  const lease = type === "lease";
  const sections = [
    [
      "Agreement Particulars",
      [
        [
          type === "shop-rental" ? "shopArea" : "propertyType",
          type === "shop-rental" ? "Shop area" : "Property type",
          "text",
          100,
        ],
      ],
    ],
    [
      type === "shop-rental"
        ? "Commercial Premises Schedule"
        : "Schedule of Premises",
      [
        [
          type === "shop-rental" ? "shopAddress" : "propertyAddress",
          "Property address",
          "textarea",
          500,
        ],
      ],
    ],
    [
      lease ? "Lessor (Owner) Particulars" : "Owner (Lessor) Particulars",
      [
        [lease ? "lessorName" : "landlordName", "Owner name", "text", 200],
        [
          lease ? "lessorContact" : "landlordContact",
          "Owner contact",
          "text",
          20,
        ],
      ],
    ],
    [
      lease ? "Lessee (Tenant) Particulars" : "Tenant Particulars",
      [
        [lease ? "lesseeName" : "tenantName", "Tenant name", "text", 200],
        [
          lease ? "lesseeContact" : "tenantContact",
          "Tenant contact",
          "text",
          20,
        ],
      ],
    ],
    [
      lease
        ? "Lease Financial Covenants & Dates"
        : "Commercial Rental Terms & Advance",
      [
        [
          lease ? "leaseAmount" : "monthlyRent",
          lease ? "Lease amount" : "Monthly rent",
          "number",
        ],
        ["securityDeposit", "Security deposit", "number"],
        [
          lease ? "leasePeriodYears" : "leasePeriodMonths",
          lease ? "Duration (years)" : "Duration (months)",
          "number",
        ],
        ["startDate", "Start date", "date"],
        ["endDate", "End date", "date"],
      ],
    ],
  ];
  return [sections[0], sections[2], sections[3], sections[1], sections[4]];
}
function display(field, value) {
  return value === "" || value == null
    ? "Not entered"
    : field[2] === "date"
      ? date(value)
      : field[2] === "number" && !field[0].includes("Period")
        ? money(value)
        : value;
}
export function AgreementForm({ type, agreementId }) {
  const customer = useProfile(),
    loaded = useAgreement(type, agreementId),
    cfg = config[type];
  const sections = sectionsFor(type),
    fields = sections.flatMap((s) => s[1]);
  const [values, setValues] = useState({}),
    [original, setOriginal] = useState({}),
    [agreement, setAgreement] = useState(null);
  const [editing, setEditing] = useState(agreementId ? null : 0),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [errors, setErrors] = useState({});
  const id = useRef(agreementId),
    lock = useRef(false);
  useEffect(() => {
    if (loaded.agreement) {
      const a = loaded.agreement,
        d = a[cfg.detail] || {},
        v = Object.fromEntries(
          fields.map(([k, , t]) => [
            k,
            d[k] == null ? "" : t === "date" ? d[k].slice(0, 10) : String(d[k]),
          ]),
        );
      setAgreement(a);
      setValues(v);
      setOriginal(v);
    }
  }, [loaded.agreement]);
  const readOnly = agreement && agreement.status !== "DRAFT";
  async function save(complete) {
    if (lock.current || readOnly || loaded.loading || loaded.error) return;
    const found = {},
      payload = {};
    fields.forEach(([key, label, kind]) => {
      const v = values[key] ?? "";
      if (complete && !v.trim()) found[key] = `${label} is required.`;
      if (
        v &&
        kind === "number" &&
        (!Number.isFinite(Number(v)) ||
          Number(v) < 0 ||
          (key.includes("Period") &&
            (!Number.isInteger(Number(v)) || Number(v) <= 0)))
      )
        found[key] = "Enter a valid positive duration or nonnegative amount.";
      if (
        complete &&
        ["monthlyRent", "leaseAmount"].includes(key) &&
        Number(v) <= 0
      )
        found[key] = `${label} must be greater than zero.`;
      if (complete && key.endsWith("Contact") && v) {
        let digits = v.replace(/\D/g, "");
        if (digits.length === 12 && digits.startsWith("91"))
          digits = digits.slice(2);
        if (
          !/^[6-9]\d{9}$/.test(digits) &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
        )
          found[key] = "Enter a valid Indian mobile number or email.";
      }
      if (!v && original[key] && ["date", "number"].includes(kind))
        found[key] =
          "Enter a replacement value; saved amounts and dates cannot be cleared.";
      if (v !== "" || !["date", "number"].includes(kind))
        payload[key] =
          kind === "number"
            ? Number(v)
            : kind === "date"
              ? `${v}T00:00:00.000Z`
              : v;
    });
    if (
      values.startDate &&
      values.endDate &&
      values.endDate <= values.startDate
    )
      found.endDate = "End date must be after start date.";
    setErrors(found);
    setError("");
    setSuccess("");
    if (Object.keys(found).length) {
      setEditing(sections.findIndex((s) => s[1].some((f) => found[f[0]])));
      setError("Please correct the highlighted fields.");
      return;
    }
    if (complete && !confirmed) {
      setError("Confirm your particulars before proceeding.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const { agreement: a } = await request(
        `/agreements/${type}${id.current ? `/${id.current}` : ""}`,
        { method: id.current ? "PATCH" : "POST", body: payload },
      );
      id.current = a.id;
      setAgreement(a);
      setOriginal({ ...values });
      window.history.replaceState({}, "", route(type, a.id));
      if (complete) {
        await request(`/agreements/${type}/${a.id}/complete`, {
          method: "POST",
        });
        go(route(type, a.id, true));
      } else setSuccess(`Draft ${a.referenceNumber} saved.`);
    } catch (e) {
      setError(e.message);
      setErrors(e.fields || {});
      const index = sections.findIndex((s) =>
        s[1].some((f) => e.fields?.[f[0]]),
      );
      if (index >= 0) setEditing(index);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Shell rental workflow customer={customer}>
      <main
        className={`flow-main ${type === "shop-rental" ? "shop-flow" : "lease-flow"}`}
      >
        <Heading title={`Create Your ${cfg.title}`} />
        <Steps />
        <Notice error={error || loaded.error} success={success} />
        {loaded.loading ? (
          <p role="status">Loading agreement…</p>
        ) : loaded.error ? (
          <button onClick={loaded.reload}>Retry</button>
        ) : (
          <div className="flow-columns">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(true);
              }}
              noValidate
            >
              <fieldset disabled={busy || readOnly} className="flow-fieldset">
                {sections.map(([title, group], i) => (
                  <section className="flow-panel" key={title}>
                    <div className="flow-panel-title">
                      <span className="flow-number">0{i + 1}</span>
                      <h2>{title}</h2>
                      {!readOnly && (
                        <button
                          type="button"
                          className="flow-edit"
                          onClick={() => setEditing(editing === i ? null : i)}
                        >
                          {editing === i ? "Review" : "Edit"}
                        </button>
                      )}
                    </div>
                    <div className="flow-fields">
                      {group.map((f) =>
                        editing === i ? (
                          <Field
                            key={f[0]}
                            field={f}
                            value={values[f[0]]}
                            error={errors[f[0]]}
                            onChange={(k, v) => {
                              setValues((p) => ({ ...p, [k]: v }));
                              setConfirmed(false);
                            }}
                          />
                        ) : (
                          <div
                            className={f[2] === "textarea" ? "wide" : ""}
                            key={f[0]}
                          >
                            <small>{f[1]}</small>
                            <div className="flow-value">
                              {display(f, values[f[0]])}
                            </div>
                            {errors[f[0]] && (
                              <p className="flow-field-error">{errors[f[0]]}</p>
                            )}
                          </div>
                        ),
                      )}
                    </div>
                  </section>
                ))}
                {!readOnly && (
                  <label className="flow-confirm">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    I confirm that these particulars are correct. Completing the
                    agreement locks it against further editing.
                  </label>
                )}
              </fieldset>
              <div className="flow-actions">
                <a
                  href="/customer/dashboard"
                  data-route
                  className="back-button"
                >
                  ← Back
                </a>
                {readOnly ? (
                  <a
                    className="customer-button"
                    href={route(type, agreement.id, true)}
                    data-route
                  >
                    Preview &amp; Stamp →
                  </a>
                ) : (
                  <div>
                    <button
                      type="button"
                      className="save-draft"
                      disabled={busy}
                      onClick={() => save(false)}
                    >
                      {busy ? "Saving…" : "Save Draft"}
                    </button>
                    <button className="customer-button" disabled={busy}>
                      Proceed to Stamp Execution →
                    </button>
                  </div>
                )}
              </div>
            </form>
            <Ledger
              entries={[
                ["Type", cfg.title],
                ["Status", agreement?.status || "Unsaved draft"],
                ...fields.map((f) => [f[1], display(f, values[f[0]])]),
              ]}
            />
          </div>
        )}
      </main>
    </Shell>
  );
}

export function CustomUpload({ type = "customized-legal", agreementId }) {
  const customer = useProfile(),
    loaded = useAgreement(type, agreementId),
    id = useRef(agreementId),
    lock = useRef(false),
    input = useRef(null);
  const [agreement, setAgreement] = useState(null),
    [file, setFile] = useState(null),
    [description, setDescription] = useState(""),
    [contactMobile, setContactMobile] = useState(""),
    [contactEmail, setContactEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  useEffect(() => {
    if (loaded.agreement) {
      setAgreement(loaded.agreement);
      setDescription(loaded.agreement.customizedDetails?.description || "");
      setContactMobile(loaded.agreement.customizedDetails?.contactMobile || "");
      setContactEmail(loaded.agreement.customizedDetails?.contactEmail || "");
    }
  }, [loaded.agreement]);
  useEffect(() => {
    if (customer && !agreementId) {
      setContactMobile((v) => v || customer.mobile || "");
      setContactEmail((v) => v || customer.email || "");
    }
  }, [customer, agreementId]);
  const source = agreement?.customizedDetails?.sourceDocument,
    readOnly = agreement && agreement.status !== "DRAFT";
  function choose(selected) {
    if (!selected) return;
    if (!/\.(pdf|jpe?g|png)$/i.test(selected.name)) {
      setError("Choose a PDF, JPEG or PNG document.");
      return;
    }
    if (!selected.size) {
      setError("The document is empty.");
      return;
    }
    setFile(selected);
    setError("");
    setSuccess("");
  }
  async function save(preview) {
    if (lock.current || readOnly || loaded.loading || loaded.error) return;
    if (!file && !source) {
      setError("Upload a source document first.");
      return;
    }
    if (
      preview &&
      !/^(?:91)?[6-9]\d{9}$/.test(contactMobile.replace(/[+ ()-]/g, ""))
    ) {
      setError("Enter a valid Indian mobile number.");
      return;
    }
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      setError("Enter a valid email address or leave it empty.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const body = new FormData();
      body.append("description", description);
      if (contactMobile.trim()) body.append("contactMobile", contactMobile);
      body.append("contactEmail", contactEmail.trim());
      if (file) body.append("document", file);
      const { agreement: a } = await request(
        `/agreements/${type}${id.current ? `/${id.current}` : ""}`,
        { method: id.current ? "PATCH" : "POST", body },
      );
      id.current = a.id;
      setAgreement(a);
      setFile(null);
      window.history.replaceState({}, "", route(type, a.id));
      if (preview) go(route(type, a.id, true));
      else setSuccess(`Draft ${a.referenceNumber} saved.`);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Shell rental workflow customer={customer}>
      <main className="flow-main upload-flow">
        <Heading title="Create Your Customized Legal Agreement" custom />
        <Steps custom />
        <Notice error={error || loaded.error} success={success} />
        {loaded.loading ? (
          <p role="status">Loading document…</p>
        ) : loaded.error ? (
          <button onClick={loaded.reload}>Retry</button>
        ) : (
          <div className="flow-columns">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(true);
              }}
            >
              <fieldset disabled={busy || readOnly} className="flow-fieldset">
                <section className="flow-panel flow-pad">
                  <h2>Upload Your Document</h2>
                  <p>Upload your document for our processing team.</p>
                  {(file || source) && (
                    <div className="flow-file">
                      <Icon name="f0d38" />
                      <div>
                        <strong>{file?.name || source.originalFilename}</strong>
                        <small>
                          {((file?.size || source.fileSize) / 1024).toFixed(1)}{" "}
                          KB • {file ? "Selected for upload" : "Saved document"}
                        </small>
                      </div>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => input.current.click()}
                        >
                          Replace
                        </button>
                      )}
                      {file && (
                        <button
                          type="button"
                          onClick={() => {
                            setFile(null);
                            input.current.value = "";
                          }}
                        >
                          Remove selection
                        </button>
                      )}
                    </div>
                  )}
                  <div
                    className="flow-drop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!busy && !readOnly) choose(e.dataTransfer.files[0]);
                    }}
                  >
                    <span className="flow-upload-icon">
                      <img
                        src="/assets/workflow/upload.png"
                        alt=""
                        width="27.5"
                        height="20"
                      />
                    </span>
                    <p>
                      Drag &amp; drop a file, or{" "}
                      <button
                        type="button"
                        className="flow-edit"
                        onClick={() => input.current.click()}
                      >
                        browse files
                      </button>
                    </p>
                    <small>
                      Accepted formats: PDF, JPEG and PNG.
                    </small>
                    <input
                      ref={input}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      aria-label="Source document"
                      onChange={(e) => choose(e.target.files[0])}
                    />
                  </div>
                  <div className="flow-note">
                    <strong>Document Processing Criteria</strong>
                    <p>
                      Your original document is securely stored for the legal
                      desk. Check that your uploaded draft is complete and
                      legible.
                    </p>
                  </div>
                </section>
                <section className="flow-panel flow-pad">
                  <h2>Special Printing &amp; Legal Instructions</h2>
                  <label htmlFor="instructions">
                    Additional instructions (optional)
                  </label>
                  <textarea
                    id="instructions"
                    rows={5}
                    maxLength={1000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                  <small>{description.length}/1000 characters</small>
                </section>
                <section className="flow-panel flow-pad">
                  <h2>Customer Contact Details</h2>
                  <p>
                    Provide your contact details so our team can contact you to
                    review your document, confirm your requirements and provide
                    the final price.
                  </p>
                  <label>
                    Email Address (optional)
                    <input
                      type="email"
                      maxLength={254}
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </label>
                  <label>
                    Mobile Number (mandatory)
                    <input
                      type="tel"
                      maxLength={20}
                      value={contactMobile}
                      onChange={(e) => setContactMobile(e.target.value)}
                      placeholder="+91 98765 43210"
                    />
                  </label>
                  <h3>Delivery &amp; Customer Record</h3>
                  <p>{customer?.fullName || "Customer account"}</p>
                  <p>
                    {customer?.mobile || ""} {customer?.email || ""}
                  </p>
                  <small>
                    Delivery details will be confirmed before payment.
                  </small>
                </section>
              </fieldset>
              <div className="flow-actions">
                <a
                  href="/customer/dashboard"
                  data-route
                  className="back-button"
                >
                  ← Back to Dashboard
                </a>
                {readOnly ? (
                  <a
                    href={route(type, agreement.id, true)}
                    data-route
                    className="customer-button"
                  >
                    Review Uploaded Document →
                  </a>
                ) : (
                  <div>
                    <button
                      type="button"
                      className="save-draft"
                      disabled={busy}
                      onClick={() => save(false)}
                    >
                      Save Draft
                    </button>
                    <button className="customer-button" disabled={busy}>
                      {busy ? "Saving…" : "Review Uploaded Document →"}
                    </button>
                  </div>
                )}
              </div>
            </form>
            <Ledger
              title="Customized Order Ledger"
              entries={[
                ["Service desk", "Customized Legal Agreement"],
                ["Document source", "Customer uploaded document"],
                ["Uploaded file", file?.name || source?.originalFilename],
                ["Customer", customer?.fullName],
                ["Reference", agreement?.referenceNumber],
                ["Status", agreement?.status || "Unsaved draft"],
              ]}
            >
              <div className="flow-note">
                Your original document will be securely provided to the
                processing team.
              </div>
            </Ledger>
          </div>
        )}
      </main>
    </Shell>
  );
}

async function documentBlob(id, signal) {
  return request(`/documents/${encodeURIComponent(id)}/download?inline=true`, {
    binary: true,
    signal,
  });
}
export function DocumentView({ preview, zoom, fetchDocument = documentBlob }) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    setError("");
    setUrl("");
    if (!preview?.sourceDocument || preview.pages) return;
    const c = new AbortController();
    let objectUrl;
    fetchDocument(preview.sourceDocument.id, c.signal)
      .then((blob) => {
        if (!c.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => {
      c.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [preview?.sourceDocument?.id, fetchDocument]);
  if (!preview || preview.mode === "GENERATING")
    return <p role="status">Loading preview…</p>;
  if (preview.mode === "SOURCE_DOCUMENT" && !preview.pages)
    return (
      <div className="flow-source" role="region" aria-label="Uploaded document. Use arrow keys to scroll." tabIndex={0}>
        <Notice error={error} />
        {url ? (
          preview.sourceDocument.mimeType.startsWith("image/") ? (
            <img
              src={url}
              alt={preview.sourceDocument.originalFilename}
              style={{ width: `${zoom}%` }}
            />
          ) : (
            <iframe
              title="Uploaded agreement document"
              src={`${url}#zoom=${zoom}`}
            />
          )
        ) : (
          !error && <p role="status">Loading source document…</p>
        )}
      </div>
    );
  if (preview.mode === "STAMP_SELECTION_REQUIRED")
    return (
      <p className="flow-note">
        Choose stamp paper to generate your agreement preview.
      </p>
    );
  if (preview.mode !== "CLIENT_TEMPLATE" && preview.mode !== "SOURCE_DOCUMENT")
    return (
      <p role="alert">The agreement preview is unavailable. Please retry.</p>
    );
  return (
    <div className="flow-document-scroll" role="region" aria-label="Agreement document pages. Use arrow keys to scroll." tabIndex={0}>
      {preview.pages.map((page, index) => (
        <img
          key={index}
          src={page.image}
          alt={`Agreement page ${index + 1}`}
          width={page.width}
          height={page.height}
          loading={index === 0 ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onContextMenu={(event) => event.preventDefault()}
          style={{
            display: "block",
            width: `${zoom}%`,
            maxWidth: "none",
            height: "auto",
            marginBottom: 16,
            marginLeft: zoom <= 100 ? "auto" : 0,
            marginRight: zoom <= 100 ? "auto" : 0,
            background: "white",
            boxShadow: "0 2px 8px #00000018",
          }}
        />
      ))}
    </div>
  );
}

export function CustomConfirmation({ agreementId }) {
  const customer = useProfile(),
    loaded = useAgreement("customized-legal", agreementId);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const a = loaded.agreement,
    d = a?.customizedDetails,
    source = d?.sourceDocument;
  useEffect(() => {
    const refresh = () => loaded.reload();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loaded.reload]);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request(`/agreements/customized-legal/${agreementId}/complete`, {
        method: "POST",
      });
      loaded.reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell rental workflow customer={customer}>
      <main className="flow-main">
        <Heading title="Customized Legal Agreement" custom />
        <Notice error={error || loaded.error} />
        {loaded.loading ? (
          <p role="status">Loading request…</p>
        ) : (
          source && (
            <section className="flow-panel flow-pad">
              <h2>
                {a.status === "DRAFT"
                  ? "Review your request"
                  : "Request submitted successfully"}
              </h2>
              {a.status !== "DRAFT" && (
                <p>
                  Your customized agreement request has been submitted
                  successfully. Our team will contact you to confirm your
                  requirements and provide the final price. You can view your
                  quotation and complete payment once it is available.
                </p>
              )}
              <Ledger
                title="Request Details"
                entries={[
                  ["Request reference", a.referenceNumber],
                  ["Agreement type", "Customized Legal Agreement"],
                  ["Document", source.originalFilename],
                  [
                    "Submitted",
                    a.submittedAt
                      ? new Date(a.submittedAt).toLocaleString()
                      : "Not yet submitted",
                  ],
                  [
                    "Current status",
                    a.status === "DRAFT"
                      ? "Draft"
                      : d.reviewStatus?.replaceAll("_", " ") ||
                        "Awaiting Review",
                  ],
                  ["Mobile", d.contactMobile || "Not supplied"],
                  ["Email", d.contactEmail || "Not supplied"],
                  ["Additional instructions", d.description || "None"],
                ]}
              />
              {!d.contactMobile && a.status !== "DRAFT" && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const values = new FormData(e.currentTarget);
                    setBusy(true);
                    try {
                      await request(
                        `/agreements/${agreementId}/request-contact`,
                        {
                          method: "PATCH",
                          body: {
                            contactMobile: values.get("mobile"),
                            contactEmail: values.get("email"),
                          },
                        },
                      );
                      loaded.reload();
                    } catch (e) {
                      setError(e.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <h2>Customer Contact Details</h2>
                  <p>
                    Supply contact details for this existing request so our team
                    can publish a quotation.
                  </p>
                  <label>
                    Mobile Number
                    <input type="tel" name="mobile" required maxLength={20} />
                  </label>
                  <label>
                    Email Address (optional)
                    <input type="email" name="email" maxLength={254} />
                  </label>
                  <button className="customer-button" disabled={busy}>
                    Save contact details
                  </button>
                </form>
              )}
              {d.quotationAmount && (
                <div className="flow-note">
                  <h2>Customized Agreement Quotation</h2>
                  <p>
                    Agreement price: <strong>{money(d.quotationAmount)}</strong>
                  </p>
                  <p>{d.quotationNotes}</p>
                  <p>
                    Published{" "}
                    {new Date(d.quotationPublishedAt).toLocaleString()} ·
                    Revision {d.quotationVersion}. Please review the latest
                    amount. Courier charges are calculated separately from your
                    delivery address at checkout.
                  </p>
                </div>
              )}
              {a.status === "DRAFT" ? (
                <>
                  <button
                    className="customer-button"
                    disabled={busy}
                    onClick={submit}
                  >
                    {busy ? "Submitting…" : "Submit for Review →"}
                  </button>
                  <a data-route href={route("customized-legal", agreementId)}>
                    Edit upload or contact details
                  </a>
                </>
              ) : a.isPaid && a.order ? (<a className="customer-button" data-route href={`/customer/orders/${a.order.id}`}>View Order Status</a>) : d.quotationAmount ? (
                <a
                  className="customer-button"
                  data-route
                  href={`/customer/agreements/${agreementId}/payment`}
                >
                  Proceed to Payment →
                </a>
              ) : (
                <p>Awaiting confirmation and pricing from our team.</p>
              )}
              <div className="flow-actions">
                <button className="save-draft" onClick={loaded.reload}>
                  Refresh request / quotation
                </button>
                <a data-route href="/customer/dashboard">
                  Customer Dashboard
                </a>
                <a data-route href="/customer/dashboard#recent">
                  My Agreements
                </a>
              </div>
            </section>
          )
        )}
      </main>
    </Shell>
  );
}

export function AgreementPreview({ type, agreementId }) {
  const cfg = config[type],
    custom = type === "customized-legal",
    customer = useProfile(),
    loaded = useAgreement(type, custom ? agreementId : null);
  const [preview, setPreview] = useState(null),
    [rules, setRules] = useState([]),
    [rulesChanged, setRulesChanged] = useState(false),
    [confirmedRules, setConfirmedRules] = useState(false),
    [metadata, setMetadata] = useState(null),
    [options, setOptions] = useState([]),
    [pricing, setPricing] = useState(null),
    [pendingOption, setPendingOption] = useState(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [zoom, setZoom] = useState(100),
    [retry, setRetry] = useState(0);
  const lock = useRef(false),
    nextStamp = useRef(null),
    viewer = useRef(null);
  useEffect(() => {
    if (!agreementId) {
      setLoading(false);
      setError("Choose a saved agreement from your dashboard first.");
      return;
    }
    const c = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([
      custom ? request(`/agreements/${agreementId}`, { signal: c.signal }) : null,
      request(`/agreements/${agreementId}/preview`, { signal: c.signal }).catch(
        (e) => {
          if (!c.signal.aborted)
            setError([e.message, ...Object.values(e.fields || {})].join(" "));
          return { preview: { mode: "PREVIEW_ERROR" } };
        },
      ),
      request(`/stamp-paper-options?agreementType=${cfg.code}`, {
        signal: c.signal,
      }),
      request(`/agreements/${agreementId}/pricing`, { signal: c.signal }),
    ])
      .then(([metadata, p, o, q]) => {
        if (c.signal.aborted) return;
        setMetadata((custom ? metadata : p).agreement ?? null);
        const saved = p.agreement?.[cfg.detail]?.wordParticulars?.customRules ?? [];
        setRules(saved);
        setRulesChanged(false);
        setConfirmedRules(false);
        setPreview(p.preview);
        setOptions(o.options);
        setPricing(q.pricing);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError([e.message, ...Object.values(e.fields || {})].join(" "));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [agreementId, cfg.code, custom, retry]);
  async function select(option) {
    nextStamp.current = option;
    setPendingOption(option);
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      // Persist one selection at a time and coalesce clicks while it is saving.
      while (nextStamp.current) {
        const selected = nextStamp.current;
        nextStamp.current = null;
        try {
          const result = await request(`/agreements/${agreementId}/stamp-paper`, {
            method: "PUT",
            body: { optionCode: selected.code },
          });
          setPricing(result.pricing);
          if (!nextStamp.current) setSuccess("Stamp paper selection saved.");
        } catch (e) {
          if (nextStamp.current) continue;
          // A failed response may arrive after the server committed the write.
          const current = await request(`/agreements/${agreementId}/pricing`).catch(() => null);
          setPricing(current?.pricing ?? null);
          if (!nextStamp.current)
            setError([e.message, ...Object.values(e.fields || {})].join(" "));
        }
      }
    } finally {
      lock.current = false;
      setPendingOption(null);
      setBusy(false);
    }
  }
  const agreementPrice = Number(pendingOption?.agreementPrice);
  const stampCost = pendingOption?.stampValue;
  const discount = Math.min(
    Number(pricing?.agentCodeDiscountLimit ?? 0),
    Math.max(0, agreementPrice - 1),
  );
  const displayedPricing = pendingOption ? {
    stampPaper: pendingOption,
    stampPaperCost: stampCost,
    serviceFee: agreementPrice - stampCost,
    totalAmount: agreementPrice - discount,
  } : pricing;
  const order = metadata?.order;
  const checkoutLocked = order && order.status !== "PENDING_PAYMENT";
  const a = custom ? loaded.agreement : metadata,
    details = a?.[cfg.detail] || {},
    fields = custom || type === "shop-lease"
      ? []
      : sectionsFor(type === "house-rental" ? "shop-rental" : type)
          .flatMap((s) => s[1]).filter(([key]) => key !== "premisesUsage")
          .map((f) =>
            type === "house-rental" && f[0] === "shopArea"
              ? ["propertyType", "Property type"]
              : type === "house-rental" && f[0] === "shopAddress"
                ? ["propertyAddress", "Property address"]
                : f,
          );
  const partyName = (party, value) => {
    const title = details.wordParticulars?.[party + "Title"];
    if (!title || !value) return value;
    const prefix = details.agreementLanguage === "TAMIL"
      ? { Mr: "திரு.", Mrs: "திருமதி.", Ms: "Ms. " }[title] : title + ". ";
    return prefix + value.trim().replace(/^(?:(?:(?:Mr|Mrs|Ms)\b\.?|திரு\.|திருமதி\.|செல்வி\.)\s*)+/iu, "");
  };
  function changeRules(next) {
    setRules(next);
    setRulesChanged(true);
    setConfirmedRules(false);
  }
  async function applyRules() {
    if (lock.current) return;
    if (a.id !== agreementId || a.status !== "DRAFT") return;
    lock.current = true;
    setBusy(true);
    try {
      const customRules = rules.map(text => text.trim()).filter(Boolean);
      if (new Set(customRules).size !== customRules.length) throw new Error("Remove duplicate rules.");
      await request("/agreements/" + type + "/" + agreementId, {
        method: "PATCH",
        body: {
          wordParticulars: { ...details.wordParticulars, customRules },
          reviewConfirmed: false,
        },
      });
      go(route(type, agreementId) + "?section=review");
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const entries = [
    ["Document type", cfg.title],
    ["Reference", a?.referenceNumber],
    ["Status", a?.status],
    ...(details.wordParticulars?.annualIncrease != null && type === "house-rental" && details.agreementLanguage === "ENGLISH" ? [["Annual Rent Increase", details.wordParticulars.annualIncrease + "%"]] : []),
    ...(custom
      ? [
          ["Document", preview?.sourceDocument?.originalFilename],
          ["Customer", customer?.fullName],
          ["Instructions", details.description],
        ]
      : type === "shop-lease"
        ? [
            ["Property type", "Commercial shop"],
            ["Agreement language", label(details.agreementLanguage)],
            ["Owner", partyName("owner", details.lessorName)], ["Owner contact", details.lessorContact],
            ["Tenant", partyName("tenant", details.lesseeName)], ["Tenant contact", details.lesseeContact],
            ["Shop / business name", details.shopName], ["Shop address", details.shopAddress],
            ["Business purpose", details.permittedUse],
            ["Lease advance", details.leaseAmount != null ? money(details.leaseAmount) : null],
            ["Lease duration (months)", details.durationMonths],
            ["Start date", details.startDate?.slice(0, 10).split("-").reverse().join("/")], ["End date", details.endDate?.slice(0, 10).split("-").reverse().join("/")],
            ["Electricity charges paid by", label(details.electricityResponsibility)],
            ["Notice period (months)", details.noticePeriodMonths],
            ["Owner parent / spouse", details.ownerParentName], ["Tenant parent / spouse", details.tenantParentName],
          ].filter(([, value]) => value != null && value !== "")
        : [
          ...fields.map((f) =>
            details.durationMonths != null && ["leasePeriodYears", "leasePeriodMonths"].includes(f[0])
              ? ["Tenancy Duration (months)", details.durationMonths]
              : [f[1], /^(landlord|lessor)Name$/.test(f[0]) ? partyName("owner", details[f[0]])
                : /^(tenant|lessee)Name$/.test(f[0]) ? partyName("tenant", details[f[0]])
                : display(f, details[f[0]])],
          ),
          ...[["Owner Parent / Spouse Name", details.ownerParentName], ["Tenant Parent / Spouse Name", details.tenantParentName]]
            .filter(([, value]) => value?.trim()),
        ]),
  ];
  return (
    <Shell rental workflow customer={customer}>
      <main
        className={`flow-main preview-flow ${type === "shop-rental" ? "shop-flow" : ""}`}
      >
        <Steps custom={custom} preview />
        <Heading
          title={`Preview Your ${custom ? "Customized Agreement" : cfg.title}`}
          custom={custom}
          preview
          unavailable={pricing?.awaitingShopLeaseApproval}
        />
        <Notice error={error || loaded.error} success={success} />
        {loading || loaded.loading ? (
          <p role="status">Loading agreement details…</p>
        ) : !preview || !a ? (
          <div className="flow-note">
            <button
              onClick={() => {
                setRetry((n) => n + 1);
                loaded.reload();
              }}
            >
              Retry
            </button>{" "}
            <a href="/customer/dashboard" data-route>
              Return to Dashboard
            </a>
          </div>
        ) : (
          <>
            <div className="flow-preview-heading">
              <h2>
                {pricing?.awaitingShopLeaseApproval ? "Review Your Draft" : "Select Your Stamp Paper"}
              </h2>
              <a
                href={route(type, agreementId)}
                data-route
                className="flow-edit"
              >
                {a.status === "DRAFT"
                  ? "Edit Agreement Details"
                  : "View Agreement Details"}
              </a>
            </div>
            {pricing?.awaitingShopLeaseApproval ? (
              <p className="flow-note" role="status">Online ordering is currently unavailable. <a href={CUSTOMER_SUPPORT_HREF}>Contact support</a></p>
            ) : <p className="flow-stamp-help">Choose the stamp paper value required for your agreement.</p>}
            {(checkoutLocked || pricing?.frozen) && <p role="status" className="flow-note">
              Stamp selection is locked for this existing order.{" "}
              {order && <a data-route href={"/customer/orders/" + order.id}>View order and payment options</a>}
            </p>}
            <div
              className="flow-stamps"
              role="group"
              aria-label="Stamp paper selection"
            >
              {!pricing?.awaitingShopLeaseApproval && options.map((o) => (
                <button
                  key={o.code}
                  type="button"
                  disabled={checkoutLocked || pricing?.frozen}
                  aria-pressed={displayedPricing?.stampPaper?.code === o.code}
                  onClick={() => select(o)}
                >
                  <span className="flow-radio" aria-hidden="true" />
                  <div>
                    <strong>{money(o.stampValue).replace(/\.00$/, "")} Stamp Paper</strong>
                    <p>Stamp value: {money(o.stampValue)}</p>
                    <small>Agreement total, including stamp paper</small>
                    <b>{money(o.agreementPrice)}</b>
                    {displayedPricing?.stampPaper?.code === o.code && <span className="stamp-selected">Selected</span>}
                  </div>
                </button>
              ))}
            </div>
            {!options.length && !pricing?.awaitingShopLeaseApproval && (
              <p className="flow-note">No stamp options are currently available. <a href={CUSTOMER_SUPPORT_HREF}>Contact support</a></p>
            )}

            <div className="flow-columns">
              {custom ? <section ref={viewer} className="flow-viewer">
                <div className="flow-toolbar">
                  <span>
                    {a.referenceNumber} {preview.language || ""}{" "}
                    {preview.stampValue ? money(preview.stampValue) : ""}
                  </span>
                  <div>
                    <button
                      aria-label="Zoom out"
                      onClick={() => setZoom((n) => Math.max(60, n - 10))}
                    >
                      −
                    </button>
                    <span>{zoom}%</span>
                    <button
                      aria-label="Fit to width"
                      onClick={() => setZoom(100)}
                    >
                      Fit
                    </button>
                    <button
                      aria-label="Zoom in"
                      onClick={() => setZoom((n) => Math.min(180, n + 10))}
                    >
                      +
                    </button>
                    <button
                      aria-label="Fullscreen preview"
                      onClick={async () => {
                        try {
                          if (document.fullscreenElement)
                            await document.exitFullscreen();
                          else await viewer.current.requestFullscreen();
                        } catch {
                          setError(
                            "Fullscreen preview is unavailable in this browser.",
                          );
                        }
                      }}
                    >
                      ⛶
                    </button>
                  </div>
                </div>
                {busy && (
                  <p className="flow-specimen-note" role="status">
                    Updating agreement preview…
                  </p>
                )}
                <DocumentView preview={preview} zoom={zoom} />
                <p className="flow-specimen-note">
                  Illustrative stamp paper preview. The actual stamp paper will
                  be provided during document processing.
                </p>
              </section> : <AgreementText preview={preview} />}
              {!custom && a.status === "DRAFT" && preview.mode === "AGREEMENT_TEXT" && (
                <section className="flow-card collection-rules">
                  <h3>Add Custom Rule in Agreement (Optional)</h3>
                  {rules.map((rule, index) => (
                    <div key={index}>
                      <label>Rule {index + 1}
                        <textarea rows={4} maxLength={3000} disabled={busy} value={rule}
                          onChange={e => changeRules(rules.map((text, i) => i === index ? e.target.value : text))} />
                      </label>
                      <button type="button" disabled={busy} onClick={() => changeRules(rules.filter((_, i) => i !== index))}>Remove Rule</button>
                    </div>
                  ))}
                  <button type="button" disabled={busy || rules.length >= 12} onClick={() => changeRules([...rules, ""])}>
                    {rules.length ? "Add Another Rule" : "Add Rule"}
                  </button>
                  <button type="button" disabled={busy || !rulesChanged} onClick={applyRules}>Apply Rules</button>
                  {rulesChanged ? <p>Apply your changes and confirm the revised agreement in Review.</p>
                    : !!rules.length && <label><input type="checkbox" checked={confirmedRules}
                      onChange={e => setConfirmedRules(e.target.checked)} /> I confirm the revised agreement shown above.</label>}
                </section>
              )}
              <Ledger
                title={
                  custom ? "Customized Order Summary" : "Live Contract Ledger"
                }
                entries={entries}
              >
                {!pricing?.awaitingShopLeaseApproval && (
                  <p className="flow-note">Agreement price includes stamp paper and preparation. Courier charges depend on your delivery location.</p>
                )}
                {!pricing?.awaitingShopLeaseApproval && <div className="flow-pricing">
                  <div>
                    <span>Stamp Paper Value</span>
                    <strong>
                      {displayedPricing?.stampPaper
                        ? money(displayedPricing.stampPaper.stampValue)
                        : "Select stamp paper"}
                    </strong>
                  </div>
                  <div>
                    <span>Stamp Paper Cost</span>
                    <strong>{money(displayedPricing?.stampPaperCost)}</strong>
                  </div>
                  <div>
                    <span>Preparation Fee</span>
                    <strong>{money(displayedPricing?.serviceFee)}</strong>
                  </div>
                  <div className="flow-total">
                    <span>Total Payable</span>
                    <strong>{money(displayedPricing?.totalAmount)}</strong>
                  </div>
                </div>}
                {a.status === "DRAFT" && !pricing?.awaitingShopLeaseApproval && (
                  <p className="flow-note">
                    Courier charges will be calculated from your delivery
                    location at checkout. Your agreement is a draft. It will be
                    completed and locked when you continue to payment.
                  </p>
                )}
                {!pricing?.awaitingShopLeaseApproval && <button
                  className="customer-button flow-full"
                  disabled={
                    busy || rulesChanged || (a.status === "DRAFT" && rules.length > 0 && !confirmedRules) || pricing?.awaitingShopLeaseApproval ||
                    (!custom && preview.mode !== "AGREEMENT_TEXT") ||
                    (!checkoutLocked && !pricing?.stampPaper)
                  }
                  onClick={() => {
                    if (lock.current || pricing?.awaitingShopLeaseApproval) return;
                    go(
                      checkoutLocked
                        ? `/customer/orders/${order.id}`
                        : `/customer/agreements/${agreementId}/payment`,
                    );
                  }}
                >
                  {checkoutLocked ? "Track Order" : "Proceed to Payment \u2192"}
                </button>}
                <a
                  className="flow-return"
                  href={route(type, agreementId)}
                  data-route
                >
                  ← Return to Previous Step
                </a>
              </Ledger>
            </div>
          </>
        )}
      </main>
    </Shell>
  );
}

const AgreementText = React.memo(function AgreementText({ preview }) {
  if (preview.mode !== "AGREEMENT_TEXT") return (
    <p role="alert">Complete the agreement details to view the full preview.</p>
  );
  const blocks = [];
  for (const paragraph of preview.paragraphs) {
    if (paragraph.number) {
      const previous = blocks.at(-1);
      if (previous?.clauses) previous.clauses.push(paragraph);
      else blocks.push({ clauses: [paragraph] });
    } else blocks.push(paragraph);
  }
  return (
    <article className="agreement-text" lang={preview.language === "TAMIL" ? "ta" : "en"}>
      <strong className="agreement-text-draft" lang="en">DRAFT — PREVIEW ONLY</strong>
      {blocks.map((block, index) => {
        if (block.clauses) return (
          <ol key={index} start={block.clauses[0].number}>
            {block.clauses.map((clause) => <li key={clause.number}>{clause.text}</li>)}
          </ol>
        );
        if (block.heading) return index === 0 ? <h2 key={index}>{block.text}</h2> : <h3 key={index}>{block.text}</h3>;
        return <p key={index}>{block.text}</p>;
      })}
    </article>
  );
});
