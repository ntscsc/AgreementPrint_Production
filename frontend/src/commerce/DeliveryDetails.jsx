import React from "react";
import "./delivery.css";

const sections = [
  [
    "delivery",
    "Enter the delivery address of the physical agreement",
    "(Enter the Owner's Address, Tenant's Address or Property Address where the physical agreement needs to be delivered.)",
    [
      ["recipientName", "Recipient Full Name", 200],
      ["recipientMobile", "Recipient Mobile Number", 20],
      ["deliveryAddress", "Delivery Address", 500],
      ["deliveryCity", "City / Town", 100],
      ["deliveryState", "State", 100],
      ["deliveryPincode", "PIN Code", 6],
    ],
  ],
];
export default function DeliveryDetails({
  agreement,
  delivery,
  fields,
  disabled,
  onChange,
}) {
  return (
    <section className="ops-card delivery-details">
      <h2>Delivery Details</h2>
      {sections.map(([key, title, description, inputs]) => (
        <fieldset key={key} className="delivery-section" disabled={disabled}>
          <legend>{title}</legend>
          <p>{description}</p>
          <div className="delivery-region">
            <label>
              Delivery Region <span aria-hidden="true">*</span>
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
              Chennai. Select Other District for delivery outside Chennai. Use
              the actual delivery address; PIN code is retained for courier
              addressing.
            </small>
            {fields.deliveryRegion && (
              <p className="ops-field-error" role="alert">
                {fields.deliveryRegion}
              </p>
            )}
          </div>
          {!agreement?.customizedDetails && (
            <label>
              Select Delivery Address *
              <select required value={delivery.deliveryAddressSource || ""} onChange={(e) => onChange("deliveryAddressSource", e.target.value)}>
                <option value="">Select delivery address</option>
                <option value="OWNER">Owner Address</option>
                <option value="TENANT">Tenant Address</option>
                <option value="PROPERTY">Property Address</option>
                <option value="OTHER">Custom Address</option>
              </select>
            </label>
          )}
          <div className="ops-form-grid">
            {inputs.map(([name, label, maxLength]) => {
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
        </fieldset>
      ))}
    </section>
  );
}
