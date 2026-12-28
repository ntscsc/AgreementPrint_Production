import { CUSTOMER_SUPPORT_HREF } from "../shared/support.js";
﻿import React from "react";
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
  const { purchasableLanguages, loading } = usePublicShopLeaseAvailability();
  return (
    <section className="agreements section" id="agreements">
      <div className="container">
        <SectionHeading
          eyebrow="Document Selection"
          title="Choose the Agreement You Need"
        />
        <div className="agreement-grid">
          {[
            {
              name: "Rental & Lease Agreements",
              description: "Create a rental or lease agreement for your home, or a rental agreement for your shop.",
              items: ["Owner and tenant details", "Property address and rental period", "Rent, deposit and notice terms"],
              action: "Choose Rental or Lease",
              path: "/customer/dashboard",
            },
            {
              name: "Shop Lease Agreement",
              description: "Set out the terms for leasing a shop or commercial premises.",
              items: ["Shop owner and tenant details", "Property and permitted business use", "Lease advance, duration and notice period"],
              action: "Start Shop Lease",
              path: "/customer/agreements/shop-lease",
            },
            {
              name: "Customized Legal Agreement",
              description: "Send an existing document to our team for preparation and printing.",
              items: ["Upload a PDF or image", "Add printing instructions", "Review your quote before payment"],
              action: "Upload Document",
              path: "/customer/agreements/customized-legal",
            },
          ].map(({ name, description, items, action, path }) => (
            <article key={path} className="agreement-card">
              <h3>{name}</h3>
              <p className="card-description">{description}</p>
              <BulletList items={items} />
              {path.endsWith("shop-lease") && !loading && !purchasableLanguages.length ? (
                <>
                  <p className="card-description">Online ordering is currently unavailable.</p>
                  <a className="button" href={CUSTOMER_SUPPORT_HREF}>Contact Support</a>
                </>
              ) : (
                <a className="button" data-route href={getAccessToken() ? path : "/customer/login?next=" + encodeURIComponent(path)}>
                  {action}
                </a>
              )}
            </article>
          ))}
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
