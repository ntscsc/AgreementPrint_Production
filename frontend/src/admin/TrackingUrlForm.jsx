import React, { useRef, useState } from "react";
import { adminRequest } from "./api.js";
import { Feedback, Modal } from "../shared/Operations.jsx";
import { isSafeTrackingUrl } from "../shared/tracking-url.js";
import "./tracking-url.css";
export default function TrackingUrlForm({ order }) {
  const [value, setValue] = useState(order.trackingUrl || ""),
    [saved, setSaved] = useState(order.trackingUrl || null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [fieldError, setFieldError] = useState(""),
    [success, setSuccess] = useState(""),
    [removing, setRemoving] = useState(false);
  const lock = useRef(false);
  async function update(remove = false) {
    if (lock.current) return;
    setError("");
    setFieldError("");
    setSuccess("");
    if (!remove && !isSafeTrackingUrl(value)) {
      setFieldError("Please enter a valid HTTPS tracking URL.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const result = await adminRequest(
        `/admin/orders/${order.id}/tracking-url`,
        {
          method: "PATCH",
          body: { trackingUrl: remove ? null : value.trim() },
        },
      );
      setSaved(result.order.trackingUrl);
      setValue(result.order.trackingUrl || "");
      setRemoving(false);
      setSuccess(
        remove
          ? "Tracking URL removed successfully."
          : "Tracking URL saved successfully.",
      );
    } catch (exception) {
      setError(exception.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="ops-card admin-tracking-url">
      <h2>Courier &amp; Dunzo Tracking URL</h2>
      <p>
        Add the courier or Dunzo tracking link so the customer can track their
        physical agreement delivery.
      </p>
      <Feedback error={error} success={success} />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          update();
        }}
      >
        <label htmlFor="admin-tracking-url">Tracking URL</label>
        <input
          id="admin-tracking-url"
          type="url"
          placeholder="Enter courier or Dunzo tracking URL"
          maxLength={2000}
          value={value}
          disabled={busy}
          aria-invalid={!!fieldError}
          aria-describedby={fieldError ? "tracking-url-error" : undefined}
          onChange={(event) => {
            setValue(event.target.value);
            setFieldError("");
            setSuccess("");
          }}
        />
        {fieldError && (
          <p id="tracking-url-error" className="ops-field-error" role="alert">
            {fieldError}
          </p>
        )}
        <div className="tracking-actions">
          <button className="ops-primary" disabled={busy}>
            {busy ? "Saving..." : "Save Tracking URL"}
          </button>
          {saved && (
            <button
              className="ops-secondary"
              type="button"
              disabled={busy}
              onClick={() => setRemoving(true)}
            >
              Remove Tracking URL
            </button>
          )}
        </div>
      </form>
      {saved && isSafeTrackingUrl(saved) && (
        <p className="ops-note">
          Saved tracking link is available to the customer.{" "}
          <a href={saved} target="_blank" rel="noopener noreferrer">
            Open saved link
          </a>
        </p>
      )}
      {removing && (
        <Modal
          title="Remove Tracking URL?"
          onClose={busy ? () => {} : () => setRemoving(false)}
          busy={busy}
        >
          <p>Remove the delivery tracking link from this order?</p>
          <div className="tracking-actions">
            <button
              className="ops-secondary"
              disabled={busy}
              onClick={() => setRemoving(false)}
            >
              Cancel
            </button>
            <button
              className="ops-primary"
              disabled={busy}
              onClick={() => update(true)}
            >
              Remove Tracking URL
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
