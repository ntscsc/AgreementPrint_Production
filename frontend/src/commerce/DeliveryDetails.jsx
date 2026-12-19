import React from "react";
import { deliveryErrors, recipientFromAgreement } from "./delivery.js";
import "./delivery.css";

const inputs = [
  ["recipientName", "Recipient Full Name", 200],
  ["recipientMobile", "Recipient Mobile Number", 20],
  ["deliveryAddress", "Delivery Address", 500],
  ["deliveryCity", "City / Town", 100],
  ["deliveryState", "State", 100],
  ["deliveryPincode", "PIN Code", 6],
];
export default function DeliveryDetails({
  agreement,
  delivery,
  fields,
  disabled,
  onChange,
  frozen,
}) {
  const source = delivery.deliveryAddressSource;
  const customized = !!agreement?.customizedDetails;
  const manual = source === "OTHER";
  const reuse = !!source && !manual;
  const original = reuse ? recipientFromAgreement(agreement, source) : {};
  const missing = deliveryErrors(original);
  const editable = frozen
    ? []
    : manual
      ? inputs
      : reuse
        ? inputs.filter(([name]) => name !== "deliveryAddress" && missing[name])
        : [];
  const showAddress = reuse || frozen;
  const address = (frozen ? delivery : original).deliveryAddress;
  const preview = inputs.filter(
    ([name]) => !editable.some(([key]) => key === name) && delivery[name],
  );
  return (
    <section className="ops-card delivery-details">
      <h2>Delivery Details</h2>
      <fieldset className="delivery-section" disabled={disabled}>
        <legend>Delivery address for the physical agreement</legend>
        <div className="delivery-region">
          <label>
            <span>
              Delivery Region <span aria-hidden="true">*</span>
            </span>
            <select
              id="checkout-deliveryRegion"
              name="deliveryRegion"
              required
              value={delivery.deliveryRegion || ""}
              onChange={(event) =>
                onChange("deliveryRegion", event.target.value)
              }
              aria-invalid={!!fields.deliveryRegion}
              aria-describedby="delivery-region-help"
            >
              <option value="">Select delivery region</option>
              <option value="CHENNAI">Chennai</option>
              <option value="OTHER_DISTRICT">Other District</option>
            </select>
          </label>
          <small id="delivery-region-help">
            Select Chennai if the physical agreement is to be delivered within
            Chennai. Select Other District for delivery outside Chennai. Use the
            actual delivery address; PIN code is retained for courier
            addressing.
          </small>
          {fields.deliveryRegion && (
            <p className="ops-field-error" role="alert">
              {fields.deliveryRegion}
            </p>
          )}
        </div>
        {(!frozen || source) && (
          <label className="delivery-source">
            <span>
              Select Delivery Address <span aria-hidden="true">*</span>
            </span>
            <select
              id="checkout-deliveryAddressSource"
              required
              value={source || ""}
              aria-invalid={!!fields.deliveryAddressSource}
              aria-describedby={
                fields.deliveryAddressSource
                  ? "checkout-deliveryAddressSource-error"
                  : undefined
              }
              onChange={(event) =>
                onChange("deliveryAddressSource", event.target.value)
              }
            >
              <option value="">Select delivery address</option>
              {!customized && (
                <>
                  <option value="OWNER">Owner Address</option>
                  <option value="TENANT">Tenant Address</option>
                  <option value="PROPERTY">Property Address</option>
                </>
              )}
              <option value="OTHER">Custom Address</option>
            </select>
            {fields.deliveryAddressSource && (
              <small
                id="checkout-deliveryAddressSource-error"
                className="ops-field-error"
              >
                {fields.deliveryAddressSource}
              </small>
            )}
          </label>
        )}
        {showAddress && (
          <div className="delivery-address-preview">
            {preview.map(([name, label]) => (
              <div key={name}>
                <strong>{label}</strong>
                <div>{delivery[name]}</div>
              </div>
            ))}
            {!frozen && (missing.deliveryAddress || fields.deliveryAddress) && (
              <p className="ops-field-error" role="alert">
                {address
                  ? "This saved address cannot be used for courier delivery."
                  : "No address is saved for this option."}{" "}
                Select Custom Address to enter the delivery address.
              </p>
            )}
          </div>
        )}
        {!!editable.length && (
          <div className="ops-form-grid">
            {editable.map(([name, label, maxLength]) => {
              const address = name.endsWith("Address");
              const props = {
                id: `checkout-${name}`,
                name,
                value: delivery[name] || "",
                maxLength,
                required: true,
                autoComplete: "off",
                "aria-invalid": !!fields[name],
                "aria-describedby": fields[name]
                  ? `checkout-${name}-error`
                  : undefined,
                onChange: (event) => onChange(name, event.target.value),
              };
              return (
                <label key={name} className={address ? "ops-wide" : ""}>
                  {label} <span aria-hidden="true">*</span>
                  {address ? (
                    <textarea {...props} rows={3} />
                  ) : (
                    <input
                      {...props}
                      type={name.endsWith("Mobile") ? "tel" : "text"}
                      inputMode={
                        name.endsWith("Pincode") ? "numeric" : undefined
                      }
                    />
                  )}
                  {fields[name] && (
                    <small
                      id={`checkout-${name}-error`}
                      className="ops-field-error"
                    >
                      {fields[name]}
                    </small>
                  )}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
    </section>
  );
}
