import React, { useEffect, useRef, useState } from "react";
import { request } from "./api.js";
import { Shell, useProfile } from "./Pages.jsx";
import { move as navigate } from "../auth/Gates.jsx";
import "./Collection.css";
import { collectionSections, collectionStep } from "./collection-steps.js";
const titles = [
  "Agreement Classification & Language",
  "Owner / Landlord (Lessor) Representation",
  "Tenant (Lessee) Representation",
  "Property & Premises Particulars",
  "Rental Terms & Financial Covenants",
  "Additional Details & Covenants",
  "Review & Statutory Confirmation",
];
const steps = [
  "Agreement",
  "Owner",
  "Tenant",
  "Property",
  "Rental Terms",
  "Additional Details",
  "Review",
];
const field = (key, label, type = "text", optional = false) => ({
  key,
  label,
  type,
  optional,
});
export default function Collection({ type, agreementId }) {
  const lease = type === "lease",
    shop = type === "shop-rental",
    name = lease
      ? "Lease Agreement"
      : shop
        ? "Shop Rental Agreement"
        : "House Rental Agreement",
    detail = lease
      ? "leaseDetails"
      : shop
        ? "shopRentalDetails"
        : "houseRentalDetails",
    owner = lease ? "lessor" : "landlord",
    tenant = lease ? "lessee" : "tenant";
  const profile = useProfile(),
    [data, setData] = useState(
      lease || shop ? {} : { durationMonths: 11, leasePeriodMonths: 11 },
    ),
    [saved, setSaved] = useState({}),
    [id, setId] = useState(agreementId),
    [status, setStatus] = useState("DRAFT"),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(!!agreementId),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    lock = useRef(false),
    form = useRef(null);
  const sourceGroups = [
    [
      field("agreementLanguage", "Agreement Language", "ENGLISH|TAMIL"),
      field("executionPlace", "Place of execution", "text", true),
      field("executionDate", "Date of execution", "date", true),
      field(
        "premisesUsage",
        "Premises Usage",
        shop ? "Commercial" : "Residential",
      ),
    ],
    [
      field(
        shop ? "shopName" : "propertyType",
        shop ? "Shop / Business Name" : "Property Type",
        shop ? "text" : "house|apartment|flat|villa",
      ),
      ...[
        "doorNumber|Door / Flat / House Number",
        "street|Street Name / Building",
        "locality|Area / Locality",
        "city|City / Town",
        "district|District",
        "state|State",
        "pincode|PIN Code",
      ].map((x) => field(...x.split("|"))),
    ],
    [
      field(owner + "Name", "Owner Full Name"),
      field("ownerParentName", "Parent / Spouse Name", "text", lease),
      field(
        "ownerRelationship",
        "Relationship to named person",
        "SON_OF|DAUGHTER_OF|SPOUSE_OF",
        true,
      ),
      field(
        "ownerAge",
        "Owner age (where present in selected source)",
        "number",
        true,
      ),
      field("ownerAddress", "Owner Permanent Address", "textarea"),
      field(owner + "Contact", "Mobile Number", "tel", true),
      field("ownerEmail", "Email Address (optional)", "email", true),
    ],
    [
      field(tenant + "Name", "Tenant Full Name"),
      field("tenantParentName", "Parent / Spouse Name", "text", lease),
      field(
        "tenantRelationship",
        "Relationship to named person",
        "SON_OF|DAUGHTER_OF|SPOUSE_OF",
        true,
      ),
      field(
        "tenantAge",
        "Tenant age (where present in selected source)",
        "number",
        true,
      ),
      field("tenantAddress", "Tenant Permanent Address", "textarea"),
      field(tenant + "Contact", "Tenant Mobile Number", "tel", true),
      field("tenantEmail", "Tenant Email Address", "email", true),
    ],
    [
      field(
        lease ? "leaseAmount" : "monthlyRent",
        lease ? "Lease Amount" : "Monthly Rent",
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
      field("durationMonths", "Tenancy Duration (months)", "number"),
      field("startDate", "Agreement Start / Possession Date", "date"),
      field("endDate", "Agreement End Date", "date"),
    ],
    [
      ...(shop ? [field("permittedUse", "Permitted business use")] : []),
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
        if (!lease && !shop && f.key === "executionDate") return false;
        if (f.key === "tenantAge") return false;
        if (f.key === "ownerAge")
          return shop && data.agreementLanguage === "TAMIL";
        if (f.key.endsWith("Relationship"))
          return data.agreementLanguage === "TAMIL";
        if (
          lease &&
          data.agreementLanguage !== "TAMIL" &&
          f.key.endsWith("ParentName")
        )
          return false;
        return true;
      })
      .map((f) => ({
        ...f,
        optional: f.key === "propertyType" && lease ? true : f.optional,
      })),
  );
  // Field definitions are unchanged; order by stable section identity.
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
  const stepLabels = steps.map((title) =>
    lease ? title.replace("Rental Terms", "Lease Terms") : title,
  );
  const path = (n, record = id) =>
    "/customer/agreements/" +
    type +
    (record ? "/" + record : "") +
    "?section=" +
    collectionSections[n] +
    (returnToReview && n < 6 ? "&return=review" : "");
  useEffect(() => {
    if (!loading && requestedStep !== step) navigate(path(step), true);
  }, [loading, requestedStep, step]);
  const schedule = (d) =>
    ["doorNumber", "street", "locality", "city", "district", "state", "pincode"]
      .map((k) => d[k])
      .filter(Boolean)
      .join(", ");
  useEffect(() => {
    if (!agreementId) return;
    const c = new AbortController();
    setLoading(true);
    request("/agreements/" + type + "/" + agreementId, { signal: c.signal })
      .then(({ agreement: a }) => {
        if (c.signal.aborted) return;
        const d = a[detail] || {};
        setData(
          lease || shop
            ? d
            : { ...d, durationMonths: 11, leasePeriodMonths: 11 },
        );
        setSaved(d);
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
  function payload() {
    const result = {};
    for (const f of groups.flat()) {
      const value = data[f.key];
      if (
        value === "" &&
        f.optional &&
        [
          "executionDate",
          "ownerAge",
          "tenantAge",
          "ownerRelationship",
          "tenantRelationship",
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
    if (!lease && result.durationMonths)
      result.leasePeriodMonths = result.durationMonths;
    if (!lease && !shop) {
      result.durationMonths = 11;
      result.leasePeriodMonths = 11;
    }
    result.reviewConfirmed = !!data.reviewConfirmed;
    return result;
  }
  function valid(n) {
    return groups[n].every(
      (f) => f.optional || String(data[f.key] ?? "").trim(),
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
      step < 6 &&
      (!valid(step) ||
        (next > step && groups.slice(0, next).some((_, i) => !valid(i))) ||
        !form.current.reportValidity())
    ) {
      setError("Complete the required fields before continuing.");
      return;
    }
    if (
      step === 6 &&
      validate &&
      (!data.reviewConfirmed || groups.some((_, i) => !valid(i)))
    ) {
      setError("Complete all required sections and confirm your particulars.");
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
      setData(a[detail]);
      setSaved(a[detail]);
      setNotice("Draft saved.");
      if (step === 6 && validate) {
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
  if (loading) return <p role="status">Loading agreement...</p>;
  const readonly = status !== "DRAFT";
  return (
    <Shell rental customer={profile}>
      <main className="collection">
        <header>
          <small>RESIDENTIAL DEED ENDORSEMENT</small>
          <h1>Create Your {name}</h1>
        </header>
        <nav aria-label="Agreement steps">
          {stepLabels.map((s, i) => (
            <button
              key={s}
              disabled={busy || (!id && i > step)}
              aria-current={step === i ? "step" : undefined}
              className={
                step === i ? "active" : i < 6 && valid(i) ? "complete" : ""
              }
              onClick={() => save(i)}
            >
              {i + 1} {s}
            </button>
          ))}
        </nav>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="collection-layout">
          <div>
            <form
              ref={form}
              onSubmit={(e) => {
                e.preventDefault();
                save(returnToReview ? 6 : Math.min(6, step + 1), true);
              }}
            >
              <section>
                <small>SECTION {step + 1} / 07</small>
                <h2>{sectionTitles[step]}</h2>
                {step === 0 && <p>Agreement Type — {name}</p>}
                {step < 6 ? (
                  <div className="collection-fields">
                    {groups[step].map((f) => (
                      <label key={f.key}>
                        {f.label}
                        {[owner + "Name", tenant + "Name"].includes(f.key) && (
                          <>
                            {" "}
                            <strong>(As Per Aadhar)</strong>
                          </>
                        )}
                        {!f.optional && " *"}
                        {f.type.includes("|") ||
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
                            <option value="">Select</option>
                            {f.type.split("|").map((o) => (
                              <option key={o}>{o}</option>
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
                            pattern={
                              f.type === "tel"
                                ? "[+]?[0-9]{10,15}"
                                : f.key === "pincode"
                                  ? "[1-9][0-9]{5}"
                                  : undefined
                            }
                            min={f.type === "number" ? 0 : undefined}
                            max={f.key === "rentDueDay" ? 31 : ["monthlyRent", "securityDeposit", "leaseAmount"].includes(f.key) ? 99999999.99 : undefined}
                            step={f.type === "number" ? (["monthlyRent", "securityDeposit", "leaseAmount"].includes(f.key) ? "0.01" : "1") : undefined}
                            readOnly={
                              !lease && !shop && f.key === "durationMonths"
                            }
                            value={
                              f.type === "date"
                                ? String(data[f.key] || "").slice(0, 10)
                                : (data[f.key] ?? "")
                            }
                            onChange={(e) =>
                              setData({
                                ...data,
                                [f.key]: e.target.value,
                                reviewConfirmed: false,
                              })
                            }
                          />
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
                          {g.map((f) => (
                            <React.Fragment key={f.key}>
                              <dt>{f.label}</dt>
                              <dd>
                                {String(saved[f.key] ?? "—").slice(
                                  0,
                                  f.type === "date" ? 10 : 500,
                                )}
                              </dd>
                            </React.Fragment>
                          ))}
                        </dl>
                      </article>
                    ))}
                    <label>
                      <input
                        type="checkbox"
                        checked={!!data.reviewConfirmed}
                        onChange={(e) =>
                          setData({
                            ...data,
                            reviewConfirmed: e.target.checked,
                          })
                        }
                      />{" "}
                      I confirm that the particulars entered are correct.
                    </label>
                  </>
                )}
                {collectionSections[step] === "property" && (
                  <aside>
                    <strong>Schedule of Demised Premises</strong>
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
                    : step === 6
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
                .filter((f) => !f.optional)
                .map((f) => (
                  <React.Fragment key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {String(data[f.key] ?? "—").slice(
                        0,
                        f.type === "date" ? 10 : 70,
                      )}
                    </dd>
                  </React.Fragment>
                ))}
            </dl>
          </aside>
        </div>
      </main>
    </Shell>
  );
}
