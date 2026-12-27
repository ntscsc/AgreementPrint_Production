import React, { useState, useRef } from "react";
import { adminRequest } from "./api.js";
import { saveBlob, Feedback } from "../shared/Operations.jsx";
const fields = [
  ["senderName", "Order creator full name"],
  ["senderMobile", "Order creator mobile"],
  ["senderAddress", "Order creator address"],
  ["senderCity", "City / Town"],
  ["senderState", "State"],
  ["senderPincode", "PIN Code"],
];
export default function CourierLabel({ order, onSaved }) {
  const [values, setValues] = useState(
      Object.fromEntries(fields.map(([key]) => [key, order[key]?.trim() || ""])),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const missing = order.hasFixedSender ? [] : fields.filter(([key]) => !order[key]?.trim());
  async function act(save) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (save) {
        await adminRequest(`/admin/orders/${order.id}/courier-sender`, {
          method: "PATCH",
          body: values,
        });
        onSaved();
      } else {
        const blob = await adminRequest(
          `/admin/orders/${order.id}/courier-label`,
          { binary: true },
        );
        await saveBlob(
          blob,
          `Courier_Label_${order.orderNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`,
        );
      }
    } catch (e) {
      setError(
        [
          e.message,
          ...Object.entries(e.fields || {}).map(
            ([key, value]) => `${key}: ${value}`,
          ),
        ].join(" "),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="ops-card">
      <h2>Courier Address Label</h2>
      <p>
        Download the sender and recipient address details for printing and
        attaching to the physical agreement delivery package.
      </p>
      <Feedback error={error} />
      {missing.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act(true);
          }}
        >
          <p>
            Missing sender information: enter the actual order creator's
            details. Existing saved details remain unchanged.
          </p>
          <div className="ops-form-grid">
            {fields.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  required
                  maxLength={key === "senderAddress" ? 500 : 200}
                  disabled={busy || !!order[key]?.trim()}
                  value={values[key]}
                  onChange={(e) =>
                    setValues({ ...values, [key]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <button disabled={busy}>Save missing sender details</button>
        </form>
      )}
      <button
        className="ops-primary"
        disabled={busy || missing.length > 0}
        onClick={() => act(false)}
      >
        {busy ? "Preparing..." : "Download FROM & TO PDF"}
      </button>
    </section>
  );
}
