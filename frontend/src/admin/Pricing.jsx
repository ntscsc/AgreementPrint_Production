import React, { useEffect, useState } from "react";
import { adminRequest } from "./api.js";
import { Feedback, Remote, useApi, dateTime } from "../shared/Operations.jsx";
import "./pricing.css";
const names = {
  HOUSE_RENTAL: "House Rental Agreement",
  LEASE: "Lease Agreement",
  SHOP_RENTAL: "Shop Rental Agreement",
};
export default function Pricing() {
  const remote = useApi("/admin/pricing", adminRequest);
  const [form, setForm] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  useEffect(() => {
    if (remote.data)
      setForm(structuredClone(remote.data.pricing.configuration));
  }, [remote.data]);
  const saved = remote.data?.pricing;
  const dirty =
    !!form && JSON.stringify(form) !== JSON.stringify(saved?.configuration);
  useEffect(() => {
    const warn = (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function amount(value) {
    if (!/^\d+(?:\.\d{0,2})?$/.test(value))
      throw new Error(
        "Enter nonnegative INR amounts with at most two decimal places.",
      );
    const [r, p = ""] = value.split(".");
    return Number(r) * 100 + Number(p.padEnd(2, "0"));
  }
  async function save(e) {
    e.preventDefault();
    if (busy || !dirty) return;
    setError("");
    setSuccess("");
    try {
      const data = new FormData(e.currentTarget),
        configuration = structuredClone(saved.configuration);
      for (const type of Object.keys(names))
        for (const stamp of [100, 200])
          configuration.standard[type][stamp] = amount(
            data.get(`${type}-${stamp}`),
          );
      const shop100 = data.get("SHOP_LEASE-100"), shop200 = data.get("SHOP_LEASE-200");
      if (shop100 || shop200) configuration.standard.SHOP_LEASE = { 100: amount(shop100), 200: amount(shop200) };
      else delete configuration.standard.SHOP_LEASE;
      configuration.shopLeasePricingApproved = data.has("shopLeasePricingApproved");
      configuration.agentCodeDiscountPaise = amount(data.get("agentDiscount"));
      configuration.withinCourierPaise = amount(data.get("within"));
      configuration.outsideCourierPaise = amount(data.get("outside"));
      if (
        !window.confirm(
          "Apply these pricing and delivery-region changes to subsequent checkouts?",
        )
      )
        return;
      setBusy(true);
      await adminRequest("/admin/pricing", {
        method: "PUT",
        body: { expectedVersion: saved.version, configuration },
      });
      setSuccess("Pricing changes saved.");
      remote.reload();
    } catch (e) {
      setError([e.message, ...Object.values(e.fields || {})].join(" "));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="admin-main pricing-page">
      <h1>Pricing Management</h1>
      <p>
        Manage agreement preparation prices, stamp paper pricing and courier
        charges across the Agreement Print platform.
      </p>
      <Feedback error={error} success={success} />
      <Remote state={remote}>
        {saved && form && (
          <form
            key={saved.version}
            onSubmit={save}
            onChange={() => {
              setForm((f) => ({ ...f, _dirty: true }));
            }}
          >
            <fieldset disabled={busy} className="pricing-fieldset">
              <section className="ops-card">
                <h2>Standard Agreement Pricing</h2>
                <p>
                  Complete agreement prices in INR, including the selected stamp
                  paper value.
                </p>
                <div className="ops-table-scroll" role="region" aria-label="Agreement pricing table. Use arrow keys to scroll." tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th>Agreement Type</th>
                        <th>₹100 stamp paper</th>
                        <th>₹200 stamp paper</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(names).map(([type, name]) => (
                        <tr key={type}>
                          <th>{name}</th>
                          {[100, 200].map((stamp) => (
                            <td key={stamp}>
                              <input
                                aria-label={`${name} ${stamp}`}
                                name={`${type}-${stamp}`}
                                type="number"
                                min={stamp}
                                max="9999999.99"
                                step="0.01"
                                required
                                defaultValue={(
                                  saved.configuration.standard[type][stamp] /
                                  100
                                ).toFixed(2)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <th>Shop Lease Agreement</th>
                        {[100, 200].map((stamp) => (
                          <td key={stamp}>
                            <input
                              aria-label={`Shop Lease Agreement ${stamp}`}
                              name={`SHOP_LEASE-${stamp}`}
                              type="number" min={stamp} max="9999999.99" step="0.01"
                              defaultValue={saved.configuration.standard.SHOP_LEASE
                                ? (saved.configuration.standard.SHOP_LEASE[stamp] / 100).toFixed(2)
                                : ""}
                              onChange={(event) => {
                                event.currentTarget.form.elements.shopLeasePricingApproved.checked = false;
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="ops-card">
                <label>
                  <input type="checkbox" name="shopLeasePricingApproved" defaultChecked={!!saved.configuration.shopLeasePricingApproved} />
                  Approve the Shop Lease prices for checkout
                </label>
              </section>
              <section className="ops-card">
                <h2>Agent Code Discount</h2>
                <label>
                  Agent Code Discount (INR)
                  <input
                    name="agentDiscount"
                    type="number"
                    min="0"
                    max="9999999.99"
                    step="0.01"
                    required
                    defaultValue={(
                      (saved.configuration.agentCodeDiscountPaise ?? 3000) / 100
                    ).toFixed(2)}
                  />
                </label>
                <p>
                  One flat discount for valid agent codes. Set 0 to disable the
                  discount while retaining referrals. The payable amount stays
                  at least INR 1.
                </p>
              </section>
              <section className="ops-card">
                <h2>Courier Charges</h2>
                <div className="pricing-grid">
                  <label>
                    Chennai (INR)
                    <input
                      name="within"
                      type="number"
                      min="0"
                      max="9999999.99"
                      step="0.01"
                      required
                      defaultValue={(
                        saved.configuration.withinCourierPaise / 100
                      ).toFixed(2)}
                    />
                  </label>
                  <label>
                    Other District (INR)
                    <input
                      name="outside"
                      type="number"
                      min="0"
                      max="9999999.99"
                      step="0.01"
                      required
                      defaultValue={(
                        saved.configuration.outsideCourierPaise / 100
                      ).toFixed(2)}
                    />
                  </label>
                </div>
                <p>
                  Customers select Chennai or Other District for the intended
                  delivery address. Charges are calculated by the server from
                  these prices. PIN codes are used for courier addressing and do
                  not determine pricing.
                </p>
              </section>
              <section className="ops-card">
                <h2>Customized Legal Agreement Pricing</h2>
                <p>
                  Customized legal agreements are priced individually after
                  reviewing the submitted document and confirming the customer's
                  requirements. The final quotation can be configured from the
                  respective order details page.
                </p>
              </section>
            </fieldset>
            <p>
              {dirty ? "Unsaved changes" : "All changes saved"} · Last updated{" "}
              {dateTime(saved.createdAt)} ·{" "}
              {saved.adminName || "Initial configuration"}
            </p>
            <button className="ops-primary" disabled={busy || !dirty}>
              {busy ? "Saving…" : "Save Pricing Changes"}
            </button>
          </form>
        )}
      </Remote>
    </main>
  );
}
