import React from "react";
export default function Hero({ notify }) {
  return (
    <>
      <section className="hero container" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow">
            Online Rental & Lease Agreements
          </p>
          <h1 id="hero-title">Create Your Rental or Lease Agreement Online</h1>
          <p className="hero-description">
            Prepare your agreement online, review the details, make payment, and
            get your finalized document delivered to you.
          </p>
          <div className="hero-actions">
            <a className="button" href="#agreements">
              Create Agreement
            </a>
            <button
              className="button secondary"
              onClick={() => notify("Track Order")}
            >
              Track Order
            </button>
          </div>
        </div>
        <article
          className="document"
          aria-label="Example residential rental agreement"
        >
          <div className="document-heading">
            <div>
              <p className="document-kicker">Draft Specification</p>
              <h2>Residential Rental Agreement</h2>
            </div>
            <p className="reference">
              Ref. ID<strong>AP-2025-0849</strong>
            </p>
          </div>
          <dl>
            {[
              ["Owner", "K. R. Ramanathan"],
              ["Tenant", "Anand Sundaram"],
              [
                "Property",
                <>
                  Flat 4B, Emerald Heights, T. Nagar,
                  <br /> Chennai
                </>,
              ],
              ["Monthly Rent", <strong>₹24,000 / month</strong>],
              ["Lease Term", "11 Months (Commencing 01 Apr 2025)"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="document-status">
            <span>Ready for Print & Delivery</span>
            <span>Original Paper</span>
          </div>
        </article>
      </section>
      <div className="trust-strip">
        <div className="container trust-items">
          {[
            "Simple Online Process",
            "Preview Before Payment",
            "Physical Document Delivery",
          ].map((text, i) => (
            <p key={text}>
              <span>0{i + 1}</span>
              {text}
            </p>
          ))}
        </div>
      </div>
    </>
  );
}
