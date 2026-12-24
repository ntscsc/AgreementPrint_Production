import React from "react";
import { getAccessToken } from "../customer/api.js";
import { usePublicShopLeaseAvailability } from "../customer/shop-lease.js";
const steps = [
  ["Choose Agreement", "Rental or Lease."],
  [
    "Enter Details",
    "Provide the required owner, tenant, property and agreement details.",
  ],
  ["Review & Pay", "Preview your agreement and complete payment."],
  [
    "Processing & Delivery",
    "NetTimeSystems processes and delivers the finalized document.",
  ],
];
const services = [
  [
    "PVC / Plastic Card",
    ["Aadhaar Card", "PAN Card", "Voter ID", "ID Cards — School & College"],
  ],
  ["Ration Card", ["New", "Address Change", "Name Addition", "Name Removal"]],
  ["PAN Card", ["New PAN Card", "Correction PAN Card"]],
  ["Passport", ["New Passport", "Renewal Passport"]],
  ["TNEB ELECTRICITY BOARD", ["New or additional Connections", "Name Transfer", "Tariff Change"]],
  ["Food Licence", ["New", "Renewal"]],
  ["Notary Services", ["Affidavits", "Indemnity Bond", "Attestation"]],
  [
    "Other Services",
    [
      "EC",
      "Copy of Document",
      "Life Certificate",
      "Rental Agreement",
    ],
  ],
];
export function SectionHeading({ eyebrow, title, children }) {
  return (
    <div className="section-heading">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h2>{title}</h2>
      {children && <p className="section-description">{children}</p>}
    </div>
  );
}
export function BulletList({ items }) {
  return (
    <ul className="bullet-list">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
export function HowItWorks() {
  return (
    <section className="how section" id="how-it-works">
      <div className="container">
        <SectionHeading eyebrow="Execution Flow" title="How It Works">
          Create your agreement in a few simple steps.
        </SectionHeading>
        <div className="steps">
          {steps.map(([title, description], i) => (
            <article className="step" key={title}>
              <p className="step-number">0{i + 1}</p>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
export function Agreements({ notify }) {
  const { languages } = usePublicShopLeaseAvailability();
  return (
    <section className="agreements section" id="agreements">
      <div className="container">
        <SectionHeading
          eyebrow="Document Selection"
          title="Choose the Agreement You Need"
        />
        <div className="agreement-grid">
          <article className="agreement-card">
            <div>
              <p className="document-kicker">Information-Based Preparation</p>
              <h3>
                Rental & Lease
                <br />
                Agreements
              </h3>
              <p className="card-description">
                Prepare a rental or lease agreement by providing the required
                owner, tenant, property and agreement details.
              </p>
              <BulletList
                items={[
                  "Owner / Landlord details",
                  "Tenant details",
                  "Property details",
                  "Rent / deposit details",
                  "Agreement duration and other required terms",
                ]}
              />
            </div>
          </article>
          <article className="agreement-card">
            <div>
              <h3>Shop Lease Agreement</h3>
              <p lang="ta">கடை குத்தகை ஒப்பந்தம்</p>
              <p className="card-description">Prepare a commercial shop lease with a lease advance, agreed term and business purpose.</p>
              {languages.length ? (
                <a className="button" data-route href={getAccessToken()
                  ? "/customer/agreements/shop-lease"
                  : "/customer/login?next=%2Fcustomer%2Fagreements%2Fshop-lease"}>
                  Create Shop Lease Agreement
                </a>
              ) : <p>Pending approval</p>}
            </div>
          </article>
          <article className="agreement-card custom-card">
            <div>
              <p className="document-kicker">Document-Based Preparation</p>
              <h3>
                Customized Legal
                <br />
                Agreements
              </h3>
              <p className="card-description">
                Have an existing agreement or legal document? Upload your PDF
                and our team will use it to prepare your agreement.
              </p>
              <BulletList
                items={[
                  "Upload the required document as a PDF",
                  "Submit the document for preparation",
                  "Provide any required information related to the document",
                ]}
              />
              <button
                className="dropzone"
                onClick={() => notify("Document Upload")}
              >
                <img src="/assets/document.png" alt="" />
                <strong>Upload PDF or Document</strong>
                <span>Max 25MB</span>
              </button>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
export function LanguageSupport() {
  return (
    <section className="language-section">
      <p className="eyebrow">
        <img src="/assets/languages.png" alt="" />
        Bilingual Provision
      </p>
      <h2>Available in English & Tamil</h2>
      <p>
        Choose the language that suits your agreement during the creation
        <br className="desktop-break" /> process.
      </p>
      <div className="language-labels">
        <span>English</span>
        <span lang="ta">தமிழ்</span>
      </div>
    </section>
  );
}
export function FinalCta() {
  return (
    <section className="final-cta section">
      <SectionHeading title="Ready to create your agreement?">
        Start your agreement online in a few simple steps.
      </SectionHeading>
      <a className="button" href="#agreements">
        Create Agreement
      </a>
    </section>
  );
}
export function Services() {
  return (
    <section className="services section" id="services">
      <div className="container">
        <SectionHeading eyebrow="Our Services" title="Additional Services">
          A range of document, identity and related services available through
          NetTimeSystems.
        </SectionHeading>
        <div className="service-grid">
          {services.map(([title, items]) => (
            <article className="service-card" key={title}>
              <h3>{title}</h3>
              <BulletList items={items} />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
