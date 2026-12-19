import React, { useState } from "react";
import { adminRequest } from "./api.js";
import { Feedback } from "../shared/Operations.jsx";
import "./tracking-url.css";

export default function TrackingUrlForm({ order }) {
  const [courierName, setCourierName] = useState(order.courierName || "");
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function update(remove = false) {
    if (busy) return;
    if (!remove && (!courierName.trim() || !trackingNumber.trim())) {
      setError("Enter both courier name and POD ID / tracking number.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const { order: saved } = await adminRequest(
        `/admin/orders/${order.id}/tracking-details`,
        { method: "PATCH", body: {
          courierName: remove ? null : courierName.trim(),
          trackingNumber: remove ? null : trackingNumber.trim(),
        } },
      );
      setCourierName(saved.courierName || "");
      setTrackingNumber(saved.trackingNumber || "");
      setSuccess(remove ? "Tracking details removed." : "Tracking details saved.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <section className="ops-card admin-tracking-url">
      <h2>Courier Tracking Details</h2>
      <Feedback error={error} success={success} />
      <form onSubmit={(e) => { e.preventDefault(); update(); }}>
        <label>Courier Name
          <input required maxLength={100} value={courierName} disabled={busy}
            onChange={(e) => setCourierName(e.target.value)} />
        </label>
        <label>POD ID / Tracking Number
          <input required type="text" maxLength={100} value={trackingNumber} disabled={busy}
            onChange={(e) => setTrackingNumber(e.target.value)} />
        </label>
        <div className="tracking-actions">
          <button disabled={busy} className="ops-primary">Save Tracking Details</button>
          <button disabled={busy} type="button" className="ops-secondary"
            onClick={() => update(true)}>Remove Tracking Details</button>
        </div>
      </form>
    </section>
  );
}
