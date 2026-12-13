import React from "react";

const fields = [
  ["senderName", "Your full name", 200],
  ["senderMobile", "Your mobile number", 20],
  ["senderAddress", "Your contact address", 500],
  ["senderCity", "Your city / town", 100],
  ["senderState", "Your state", 100],
  ["senderPincode", "Your PIN code", 6],
];
export default function CustomerContact({
  customer,
  delivery,
  fields: errors,
  disabled,
  onChange,
}) {
  return (
    <section className="ops-card delivery-details">
      <h2>Your Contact Information</h2>
      <p>
        Your details will appear as the sender on the courier package. Enter
        your own contact address, even if you are preparing the agreement for
        someone else.
      </p>
      <fieldset className="delivery-section" disabled={disabled}>
        <legend>Ordering customer</legend>
        <div className="ops-form-grid">
          {fields.map(([key, label, maxLength]) => (
            <label
              key={key}
              className={key === "senderAddress" ? "ops-wide" : ""}
            >
              {label} <span aria-hidden="true">*</span>
              {key === "senderAddress" ? (
                <textarea
                  id={`checkout-${key}`}
                  rows={2}
                  required
                  maxLength={maxLength}
                  value={delivery[key] || ""}
                  onChange={(e) => onChange(key, e.target.value)}
                  aria-invalid={!!errors[key]}
                />
              ) : (
                <input
                  id={`checkout-${key}`}
                  required
                  maxLength={maxLength}
                  type={key.endsWith("Mobile") ? "tel" : "text"}
                  inputMode={key.endsWith("Pincode") ? "numeric" : undefined}
                  value={delivery[key] || ""}
                  readOnly={
                    key === "senderName"
                      ? !!customer?.fullName
                      : key === "senderMobile"
                        ? !!customer?.mobile
                        : false
                  }
                  onChange={(e) => onChange(key, e.target.value)}
                  aria-invalid={!!errors[key]}
                />
              )}
              {errors[key] && (
                <small className="ops-field-error">{errors[key]}</small>
              )}
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
