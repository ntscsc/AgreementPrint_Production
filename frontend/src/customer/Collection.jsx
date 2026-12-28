import { CUSTOMER_SUPPORT_HREF } from "../shared/support.js";
﻿import React, { useEffect, useRef, useState } from "react";
import { request } from "./api.js";
import { Shell, useProfile } from "./Pages.jsx";
import { move as navigate } from "../auth/Gates.jsx";
import "./Collection.css";
import { useShopLeaseAvailability } from "./shop-lease.js";
import { collectionSections, collectionLabels, collectionStep, reviewStep } from "./collection-steps.js";
import { amountMaximum, durationMaximum, liveAmountWords, inclusiveEndDate } from "./collection-values.js";
const courierKeys = ["ownerCity", "ownerState", "ownerPincode", "tenantCity", "tenantState", "tenantPincode", "propertyRecipient", "propertyMobile"];
const moneyFields = ["monthlyRent", "securityDeposit", "leaseAmount", "paintingDeduction"];
const titles = [
  "Agreement Classification & Language",
  "Owner / Landlord (Lessor) Representation",
  "Tenant (Lessee) Representation",
  "Property & Premises Particulars",
  "Rental Terms & Financial Covenants",
  "Additional Details & Covenants",
  "Review & Statutory Confirmation",
];
const field = (key, label, type = "text", optional = false) => ({
  key,
  label,
  type,
  optional,
});
export default function Collection({ type, agreementId }) {
  const shopLease = type === "shop-lease";
  const { languages: shopLeaseLanguages, purchasableLanguages, loading: shopLeaseLoading, error: availabilityError } = useShopLeaseAvailability(shopLease);
  const lease = type === "lease" || shopLease,
    shop = type === "shop-rental" || shopLease,
    name = shopLease ? "Shop Lease Agreement" : lease
      ? "Lease Agreement"
      : shop
        ? "Shop Rental Agreement"
        : "House Rental Agreement",
    detail = shopLease ? "shopLeaseDetails" : lease
      ? "leaseDetails"
      : shop
        ? "shopRentalDetails"
        : "houseRentalDetails",
    owner = lease ? "lessor" : "landlord",
    tenant = lease ? "lessee" : "tenant";
  const profile = useProfile(),
    [data, setData] = useState({ annualIncrease: 10, durationMonths: 11, ...(shopLease ? { electricityResponsibility: "TENANT", noticePeriodMonths: 3, premisesUsage: "Commercial" } : {}) }),
    [saved, setSaved] = useState({}),
    [id, setId] = useState(agreementId),
    [status, setStatus] = useState("DRAFT"),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(!!agreementId),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirmationError, setConfirmationError] = useState(false),
    confirmation = useRef(null),
    lock = useRef(false),
    form = useRef(null);
  const tamilShopRental = shop && !shopLease && data.agreementLanguage === "TAMIL";
  const legacyAddress = !!agreementId && saved.wordParticulars?.ownerCity === undefined;
  const missingLegacyContact = key => legacyAddress &&
    (courierKeys.includes(key) || key === owner + "Contact") && !saved[key];
  const sourceGroups = [
    [
      field("agreementLanguage", "Agreement Language", shopLease ? shopLeaseLanguages.join("|") : "ENGLISH|TAMIL"),
    ],
    [
      field(
        shop ? "shopName" : "propertyType",
        shop ? "Shop / Business Name" : "Property Type",
        shop ? "text" : "house|apartment|flat|villa",
        shopLease,
      ),
      ...[
        shopLease ? "doorNumber|Door / Shop Number" : "doorNumber|Door / Flat / House Number",
        "street|Street Name / Building",
        "locality|Area / Locality",
        "city|City / Town / District",
        "state|State",
        "pincode|PIN Code",
      ].map((x) => field(...x.split("|"))),
      field("propertyRecipient", "Property delivery recipient (optional)", "text", true),
      field("propertyMobile", "Property delivery mobile (optional)", "tel", true),
      ...(shopLease ? [field("permittedUse", "Business Purpose / Nature of Business (optional)", "text", true)] : []),
    ],
    [
      field("ownerTitle", "Owner Title", "Mr|Mrs|Ms"),
      field(owner + "Name", shopLease ? "Owner Full Name (As Per Aadhaar)" : "Owner Full Name"),
      field("ownerParentName", "Parent / Spouse Name (optional)", "text", true),
      field(
        "ownerRelationship",
        "Relationship to named person",
        "SON_OF|DAUGHTER_OF|SPOUSE_OF",
        true,
      ),
      field(
        "ownerAge",
        "Owner Age",
        "number",
      ),
      field("ownerAddress", "Owner Permanent Address", "textarea"),
      field("ownerCity", "City / Town / District"),
      field("ownerState", "State"),
      field("ownerPincode", "PIN Code"),
      field(owner + "Contact", tamilShopRental ? "Owner Mobile Number (optional)" : "Owner Mobile Number", "tel", tamilShopRental),
      field("ownerEmail", "Email Address (optional)", "email", true),
    ],
    [
      field("tenantTitle", "Tenant Title", "Mr|Mrs|Ms"),
      field(tenant + "Name", shopLease ? "Tenant Full Name (As Per Aadhaar)" : "Tenant Full Name"),
      field("tenantParentName", "Parent / Spouse Name (optional)", "text", true),
      field(
        "tenantRelationship",
        "Relationship to named person",
        "SON_OF|DAUGHTER_OF|SPOUSE_OF",
        true,
      ),
      field(
        "tenantAge",
        "Tenant Age",
        "number",
        !shopLease,
      ),
      field("tenantAddress", "Tenant Permanent Address", "textarea"),
      field("tenantCity", "City / Town / District"),
      field("tenantState", "State"),
      field("tenantPincode", "PIN Code"),
      field(tenant + "Contact", "Tenant Mobile Number (optional)", "tel", true),
      field("tenantEmail", "Tenant Email Address", "email", true),
    ],
    [
      field(
        lease ? "leaseAmount" : "monthlyRent",
        shopLease ? "Lease Advance Amount" : lease ? "Lease Amount" : "Monthly Rent",
        "number",
      ),
      ...(!lease
        ? [field("rentDueDay", "Rent Due Date (day of month)", "number")]
        : []),
      ...(!lease
        ? [
            field(
              "securityDeposit",
              "Security Advance / Security Deposit",
              "number",
            ),
          ]
        : []),
      ...(!shop && !lease && data.agreementLanguage === "ENGLISH"
        ? [field("annualIncrease", "Annual Rent Increase (%)", "number")]
        : []),
      ...(!shopLease && data.agreementLanguage === "ENGLISH"
        ? [field("paintingDeduction", "Painting Deduction", "number")]
        : []),
      field("durationMonths", shopLease ? "Lease Duration (months)" : "Tenancy Duration (months)", "number"),
      field("startDate", "Agreement Start / Possession Date", "date"),
      field("endDate", "Agreement End Date", "date"),
    ],
    [
      ...(shop && !shopLease ? [field("permittedUse", "Permitted business use (optional)", "text", true)] : []),
      field("electricityResponsibility",
        data.agreementLanguage === "TAMIL" && !lease && !shop ? "Electricity Connection Charge Paid By" : "Electricity Charges Paid By",
        "OWNER|TENANT"),
      field("noticePeriodMonths", "Notice Period (months)", "number"),
      field("witness1Name", "Witness 1 Full Legal Name", "text", true),
      field(
        "witness1Address",
        "Witness 1 Residential Address / City",
        "text",
        true,
      ),
      field("witness2Name", "Witness 2 Full Legal Name", "text", true),
      field(
        "witness2Address",
        "Witness 2 Residential Address / City",
        "text",
        true,
      ),
    ],
  ].map((group) =>
    group
      .filter((f) => {
        if (tamilShopRental && f.key.startsWith("electricity")) return false;
        if (f.key === "tenantAge") return shopLease;
        if (f.key === "ownerAge")
          return shopLease || (shop && data.agreementLanguage === "TAMIL");
        if (f.key.endsWith("Relationship"))
          return Boolean(String(data[f.key.replace("Relationship", "ParentName")] ?? "").trim());
        return true;
      })
      .map((f) => ({
        ...f,
        optional: f.optional || (f.key === "propertyType" && lease) ||
          missingLegacyContact(f.key),
      })),
  );
  // Order fields by stable section identity.
  const groups = [
    sourceGroups[0],
    sourceGroups[2],
    sourceGroups[3],
    sourceGroups[1],
    sourceGroups[4],
    sourceGroups[5],
  ];
  const params = new URLSearchParams(location.search);
  const requestedStep = collectionStep(location.search);
  const firstIncomplete = groups.findIndex((_, index) => !valid(index));
  const step =
    status !== "DRAFT" || firstIncomplete < 0
      ? requestedStep
      : Math.min(requestedStep, firstIncomplete);
  const returnToReview = params.get("return") === "review";
  const sectionTitles = titles.map((title) =>
    lease ? title.replace("Rental Terms", "Lease Terms") : title,
  );
  const stepLabels = collectionLabels.map((title) =>
    lease ? title.replace("Rental Terms", "Lease Terms") : title,
  );
  const path = (n, record = id) =>
    "/customer/agreements/" +
    type +
    (record ? "/" + record : "") +
    "?section=" +
    collectionSections[n] +
    (returnToReview && n < reviewStep ? "&return=review" : "");
  useEffect(() => {
    if (!loading && requestedStep !== step) navigate(path(step), true);
  }, [loading, requestedStep, step]);
  const schedule = (d) =>
    ["doorNumber", "street", "locality", "city", "district", "state", "pincode"]
      .map((k) => d[k])
      .filter((value, index, values) => value && values.indexOf(value) === index)
      .join(", ");
  useEffect(() => {
    if (!agreementId) return;
    const c = new AbortController();
    setLoading(true);
    request("/agreements/" + type + "/" + agreementId, { signal: c.signal })
      .then(({ agreement: a }) => {
        if (c.signal.aborted) return;
        const d = a[detail] || {};
        const draft = {
          ...d,
          city: [...new Set([d.city, d.district].filter(Boolean))].join(", "),
          district: "",
          annualIncrease: 10,
          ...d.wordParticulars,
          durationMonths: d.durationMonths ??
            (lease ? (d.leasePeriodYears ? d.leasePeriodYears * 12 : null) : d.leasePeriodMonths),
        };
        setData(draft);
        setSaved(draft);
        setStatus(a.status);
        setId(a.id);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [agreementId, type]);
  useEffect(() => {
    const warn = (e) => {
      if (JSON.stringify(data) !== JSON.stringify(saved)) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [data, saved]);
  function updateInput(key, value) {
    setData((previous) => {
      const next = { ...previous, [key]: value, reviewConfirmed: false };
      if (key === "leaseAmount" || key === "agreementLanguage") delete next.leaseAmountWords;
      if (key === "startDate" || key === "durationMonths") {
        next.endDate = inclusiveEndDate(String(next.startDate ?? "").slice(0, 10), next.durationMonths);
      }
      return next;
    });
  }
  function payload() {
    const result = { premisesUsage: data.premisesUsage || (shop ? "Commercial" : "Residential") };
    for (const f of groups.flat()) {
      if (courierKeys.includes(f.key)) continue;
      if (["annualIncrease", "ownerTitle", "tenantTitle", "paintingDeduction"].includes(f.key)) continue;
      const value = data[f.key];
      if (
        value === "" &&
        [
          "startDate",
          "endDate",
          "durationMonths",
          "ownerAge",
          "tenantAge",
          "ownerRelationship",
          "tenantRelationship",
          ...(shopLease ? ["leaseAmount"] : []),
        ].includes(f.key)
      ) {
        result[f.key] = null;
        continue;
      }
      if (
        value !== undefined &&
        value !== null &&
        (value !== "" || !["number", "date"].includes(f.type))
      )
        result[f.key] =
          f.type === "number"
            ? Number(value)
            : f.type === "date"
              ? new Date(value).toISOString()
              : value;
    }
    result[shop ? "shopAddress" : "propertyAddress"] =
      schedule(data) || data[shop ? "shopAddress" : "propertyAddress"] || "";
    for (const party of ["owner", "tenant"]) {
      if (data[party + "ParentName"] === "") result[party + "Relationship"] = null;
    }
    if (!lease && result.durationMonths !== undefined)
      result.leasePeriodMonths = result.durationMonths;
    result.wordParticulars = {
      ...data.wordParticulars,
      ...Object.fromEntries(courierKeys
        .filter(key => !legacyAddress || data[key] != null)
        .map(key => [key, String(data[key] ?? "").trim()])),
      ...(!shop && !lease && data.agreementLanguage === "ENGLISH" ? {
        annualIncrease: data.annualIncrease === "" ? null : Number(data.annualIncrease ?? 10),
      } : {}),
      ownerTitle: data.ownerTitle || null,
      tenantTitle: data.tenantTitle || null,
      ...(!shopLease ? { paintingDeduction:
        data.agreementLanguage === "ENGLISH" && data.paintingDeduction != null && data.paintingDeduction !== ""
          ? Number(data.paintingDeduction) : null } : {}),
      customRules: (data.customRules ?? []).map((rule) => rule.trim()).filter(Boolean),
    };
    result.district = "";

    if (tamilShopRental) {
      // Keep existing Tamil contractual choices. New drafts inherit the source clauses.
      result.electricityResponsibility = saved.agreementLanguage === "TAMIL" ? saved.electricityResponsibility ?? null : null;
      result.electricityDepositResponsibility = saved.agreementLanguage === "TAMIL" ? saved.electricityDepositResponsibility ?? null : null;
    }
    result.reviewConfirmed = !!data.reviewConfirmed;
    return result;
  }
  function displayParticular(d, f) {
    if (f.type === "date" && d[f.key]) return String(d[f.key]).slice(0, 10).split("-").reverse().join("/");
    const value = String(d[f.key] ?? "—");
    if (value === "OWNER" || value === "TENANT") return value === "OWNER" ? "Owner" : "Tenant";
    const title = f.key === owner + "Name" ? d.ownerTitle : f.key === tenant + "Name" ? d.tenantTitle : null;
    if (shopLease && f.key === "leaseAmount" && d[f.key] != null) {
      const amount = Number(d[f.key]).toLocaleString("en-IN", { maximumFractionDigits: 2 });
      const words = d.leaseAmountWords;
      return words ? `${amount} (${words})` : amount;
    }
    if (!title || !d[f.key]) return value;
    const prefix = title === "Ms" || d.agreementLanguage !== "TAMIL"
      ? title + ". " : title === "Mr" ? "திரு." : "திருமதி.";
    return prefix + value.trim().replace(/^(?:(?:(?:Mr|Mrs|Ms)\b\.?|திரு\.|திருமதி\.|செல்வி\.)\s*)+/iu, "");
  }
  function valid(n) {
    return groups[n].every(
      (f) => f.optional || (String(data[f.key] ?? "").trim() &&
        (!shopLease || f.key !== "leaseAmount" || Number(data[f.key]) > 0)),
    );
  }
  async function save(next = step, validate = false) {
    if (readonly) {
      navigate(path(next));
      return;
    }
    if (lock.current) return;
    setError("");
    setNotice("");
    if (
      (validate || next > step) &&
      step < reviewStep &&
      (!valid(step) ||
        (next > step && groups.slice(0, next).some((_, i) => !valid(i))) ||
        !form.current.reportValidity())
    ) {
      setError("Complete the required fields before continuing.");
      return;
    }
    if (step === reviewStep && validate && !data.reviewConfirmed) {
      setConfirmationError(true);
      confirmation.current?.focus();
      return;
    }
    if (step === reviewStep && validate && groups.some((_, i) => !valid(i))) {
      setError("Complete all required sections before continuing.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const { agreement: a } = await request(
        "/agreements/" + type + (id ? "/" + id : ""),
        { method: id ? "PATCH" : "POST", body: payload() },
      );
      setId(a.id);
      const updated = { annualIncrease: 10, ...a[detail], ...a[detail].wordParticulars };
      updated.city = [...new Set([updated.city, updated.district].filter(Boolean))].join(", ");
      updated.district = "";
      updated.durationMonths ??= lease ? updated.leasePeriodYears * 12 || null : updated.leasePeriodMonths;
      setData(updated);
      setSaved(updated);
      setNotice("Draft saved.");
      if (step === reviewStep && validate) {
        const result = await request("/agreements/" + a.id + "/validate", {
          method: "POST",
        });
        if (result.validation?.valid === false || result.valid === false) {
          setError(
            (result.issues || result.errors || [])
              .map((i) => i.message)
              .join(" ") || "Please complete the agreement particulars.",
          );
          return;
        }
        navigate("/customer/agreements/" + type + "/" + a.id + "/preview");
      } else navigate(path(next, a.id), true);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (loading || (shopLease && shopLeaseLoading))
    return <p role="status">Loading agreement...</p>;
  if (shopLease && !shopLeaseLanguages.length && status === "DRAFT") return (
    <Shell rental customer={profile}>
      <main className="collection">
        <h1>Shop Lease Agreement</h1>
        <p role="status">Online ordering for this agreement is currently unavailable. Please contact our team for assistance.</p>
      </main>
    </Shell>
  );
  const readonly = status !== "DRAFT";
  return (
    <Shell rental customer={profile}>
      <main className="collection">
        <header>
          <small>{shopLease ? "COMMERCIAL LEASE" : "RESIDENTIAL DEED ENDORSEMENT"}</small>
          <h1>Create Your {name}</h1>
        </header>
        <nav aria-label="Agreement steps">
          {stepLabels.map((s, i) => (
            <button
              key={s}
              disabled={busy || (!id && i > step) || (i > reviewStep && step !== reviewStep && !readonly)}
              aria-current={step === i ? "step" : undefined}
              className={
                step === i ? "active" : i < reviewStep && valid(i) ? "complete" : ""
              }
              onClick={() => i > reviewStep ? (readonly ? navigate("/customer/agreements/" + type + "/" + id + "/preview") : save(reviewStep, true)) : save(i)}
            >
              {i + 1} {s}
            </button>
          ))}
        </nav>
        {shopLease && !readonly && (
          availabilityError || !purchasableLanguages.length ||
          (data.agreementLanguage && !purchasableLanguages.includes(data.agreementLanguage))
        ) && <p className="shop-availability" role="status">
          Online ordering for this agreement is currently unavailable. <a href={CUSTOMER_SUPPORT_HREF}>Contact our team for assistance.</a>
        </p>}
        {shopLease && !data.agreementLanguage && purchasableLanguages.length === 1 && (
          <p className="shop-availability">Online ordering is available in {purchasableLanguages[0] === "TAMIL" ? "Tamil" : "English"} only.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="collection-layout">
          <div>
            <form
              ref={form}
              onSubmit={(e) => {
                e.preventDefault();
                save(returnToReview ? reviewStep : Math.min(reviewStep, step + 1), true);
              }}
            >
              <section>
                <small>STEP {step + 1} / {collectionLabels.length}</small>
                <h2>{sectionTitles[step]}</h2>
                {step === 0 && <p>Agreement Type — {name}</p>}
                {step < reviewStep ? (
                  <div className="collection-fields">
                    {groups[step].map((f) => (
                      <label key={f.key}>
                        {f.label}
                        {f.key === "permittedUse" && <small style={{ display: "block" }}>{shopLease ? "Eg. Grocery shop, departmental store, tailoring shop." : "Eg. Retail clothing business, stationery shop."}</small>}
                        {!shopLease && [owner + "Name", tenant + "Name"].includes(f.key) && (
                          <>
                            {" "}
                            <strong>(As Per Aadhar)</strong>
                          </>
                        )}
                        {!f.optional && " *"}
                        {(shopLease && f.key === "agreementLanguage") || f.type.includes("|") ||
                        ["Residential", "Commercial"].includes(f.type) ? (
                          <select
                            required={!f.optional}
                            disabled={busy || readonly}
                            value={data[f.key] ?? ""}
                            onChange={(e) =>
                              setData({
                                ...data,
                                [f.key]: e.target.value,
                                reviewConfirmed: false,
                              })
                            }
                          >
                            <option value="">{f.key.endsWith("Title") ? "Select Title" : "Select"}</option>
                            {(shopLease && f.key === "agreementLanguage" ? shopLeaseLanguages : f.type.split("|")).map((o) => (
                              <option key={o} value={o}>{f.key.endsWith("Title") ? o + "." : o === "OWNER" ? "Owner" : o === "TENANT" ? "Tenant" : shopLease && o === "TAMIL" ? "Tamil (தமிழ்)" : shopLease && o === "ENGLISH" ? "English" : o}</option>
                            ))}
                          </select>
                        ) : f.type === "textarea" ? (
                          <textarea
                            required={!f.optional}
                            disabled={busy || readonly}
                            value={data[f.key] ?? ""}
                            onChange={(e) =>
                              setData({
                                ...data,
                                [f.key]: e.target.value,
                                reviewConfirmed: false,
                              })
                            }
                          />
                        ) : (
                          <input
                            required={!f.optional}
                            disabled={busy || readonly}
                            type={f.type}
                            readOnly={shopLease && f.key === "endDate"}
                            pattern={
                              f.type === "tel"
                                ? "(?:[+]?91)?[6-9][0-9]{9}"
                                : f.key.toLowerCase().endsWith("pincode")
                                  ? "[1-9][0-9]{5}"
                                  : undefined
                            }
                            min={f.key === "endDate" ? data.startDate?.slice(0, 10) || undefined : f.type === "number" ? (f.key === "durationMonths" || f.key === "rentDueDay" || f.key === "noticePeriodMonths" ? 1 : shopLease && f.key === "leaseAmount" ? 0.01 : 0) : undefined}
                            max={["durationMonths", "noticePeriodMonths"].includes(f.key) ? durationMaximum : f.key === "annualIncrease" ? 100 : f.key === "rentDueDay" ? 31 : moneyFields.includes(f.key) ? amountMaximum : shopLease && f.key.endsWith("Age") ? 150 : undefined}
                            step={f.type === "number" ? (moneyFields.includes(f.key) || f.key === "annualIncrease" ? "0.01" : "1") : undefined}
                            aria-describedby={moneyFields.includes(f.key) ? `${f.key}-words` : undefined}
                            value={
                              f.type === "date"
                                ? String(data[f.key] || "").slice(0, 10)
                                : (data[f.key] ?? "")
                            }
                            onChange={(e) => updateInput(f.key, e.target.value)}
                          />
                        )}
                        {moneyFields.includes(f.key) && (
                          <small className="collection-amount-words" id={`${f.key}-words`}>
                            {liveAmountWords(data[f.key])}
                          </small>
                        )}
                      </label>
                    ))}
                  </div>
                ) : (
                  <>
                    {groups.map((g, i) => (
                      <article key={i}>
                        <button
                          type="button"
                          onClick={() => navigate(path(i) + "&return=review")}
                        >
                          Edit
                        </button>
                        <h3>{sectionTitles[i]}</h3>
                        <dl>
                          {g.filter((f) => !f.key.endsWith("Title") && (!f.optional || String(saved[f.key] ?? "").trim())).map((f) => (
                            <React.Fragment key={f.key}>
                              <dt>{f.label}</dt>
                              <dd>
                                {displayParticular(saved, f).slice(
                                  0,
                                  f.type === "date" ? 10 : 500,
                                )}
                              </dd>
                            </React.Fragment>
                          ))}
                        </dl>
                      </article>
                    ))}
                    {!!saved.customRules?.length && <RuleList rules={saved.customRules} />}
                    <label>
                      <input
                        type="checkbox"
                        ref={confirmation}
                        disabled={readonly}
                        checked={!!data.reviewConfirmed}
                        aria-invalid={confirmationError || undefined}
                        aria-describedby={confirmationError ? "collection-confirmation-error" : undefined}
                        onChange={(e) => {
                          setConfirmationError(false);
                          setData({ ...data, reviewConfirmed: e.target.checked });
                        }}
                      />{" "}
                      I confirm that the particulars entered are correct.
                    </label>
                    {confirmationError && (
                      <p className="collection-confirmation-error" id="collection-confirmation-error" role="alert">
                        Please confirm that the particulars entered are correct before proceeding.
                      </p>
                    )}
                  </>
                )}
                {collectionSections[step] === "property" && (
                  <aside>
                    <strong>Schedule of Premises</strong>
                    <p>{schedule(data) || "Enter the premises address"}</p>
                  </aside>
                )}
              </section>
              <div className="collection-actions">
                <button
                  type="button"
                  disabled={busy || step === 0}
                  onClick={() => save(step - 1)}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy || readonly}
                  onClick={() => save()}
                >
                  Save Draft
                </button>
                <button disabled={busy || readonly}>
                  {busy
                    ? "Saving..."
                    : step === reviewStep
                      ? "Proceed to Stamp Execution"
                      : "Save & Continue"}
                </button>
              </div>
            </form>
          </div>
          <aside className="collection-summary">
            <small>LIVE CONTRACT LEDGER</small>
            <h2>Agreement Summary</h2>
            <dl>
              <dt>Type</dt>
              <dd>{name}</dd>
              {groups
                .flat()
                .filter((f) => !f.key.endsWith("Title") && (!f.optional || (f.key.endsWith("ParentName") && String(data[f.key] ?? "").trim())))
                .map((f) => (
                  <React.Fragment key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {displayParticular(data, f).slice(
                        0,
                        f.type === "date" ? 10 : 70,
                      )}
                    </dd>
                  </React.Fragment>
                ))}
            </dl>
            {!!data.customRules?.some((rule) => rule.trim()) && (
              <><h3>Custom Rules</h3><RuleList rules={data.customRules} /></>
            )}
          </aside>
        </div>
      </main>
    </Shell>
  );
}

function RuleList({ rules = [] }) {
  const populated = rules.map((rule) => rule.trim()).filter(Boolean);
  return populated.length > 0 && (
    <ol className="collection-rule-list">
      {populated.map((rule, index) => <li key={index}>{rule}</li>)}
    </ol>
  );
}
