import React, { useEffect } from "react";
import Header from "../components/Header.jsx";
import Footer from "../components/Footer.jsx";
import { business, policyLinks } from "./business.js";
import { pages } from "./content.js";
import "./legal.css";

export function PolicyReferences({ payment = false }) {
  return (
    <p className="policy-references">
      {payment
        ? "Before paying, review our "
        : "Before submitting information or continuing with Google, review our "}
      {policyLinks.slice(0, payment ? 4 : 2).map(([label, href], i) => (
        <React.Fragment key={href}>
          {i > 0 && ", "}
          <a href={href} target="_blank" rel="noopener noreferrer">
            {label}
            <span className="policy-new-tab"> (opens in a new tab)</span>
          </a>
        </React.Fragment>
      ))}
      .{" "}
      <a href="/contact-us" target="_blank" rel="noopener noreferrer">
        Contact support
        <span className="policy-new-tab"> (opens in a new tab)</span>
      </a>
      .
    </p>
  );
}

export default function PublicPage({ path }) {
  const page = pages[path];
  useEffect(() => {
    const previousTitle = document.title;
    const original = [];
    document.title = `${page.title} | ${business.platform}`;
    for (const [selector, tag, attr, value] of [
      ['meta[name="description"]', "meta", "content", page.description],
      ['link[rel="canonical"]', "link", "href", business.website + path],
    ]) {
      let node = document.head.querySelector(selector);
      const created = !node;
      if (!node) {
        node = document.createElement(tag);
        node.setAttribute(
          tag === "meta" ? "name" : "rel",
          tag === "meta" ? "description" : "canonical",
        );
        document.head.append(node);
      }
      original.push({ node, created, attr, value: node.getAttribute(attr) });
      node.setAttribute(attr, value);
    }
    return () => {
      document.title = previousTitle;
      for (const item of original) {
        if (item.created) item.node.remove();
        else if (item.value === null) item.node.removeAttribute(item.attr);
        else item.node.setAttribute(item.attr, item.value);
      }
    };
  }, [page, path]);
  const notify = () => window.location.assign("/customer/login");
  return (
    <>
      <Header notify={notify} />
      <main id="main-content" className="legal-page">
        <p className="legal-eyebrow">
          {business.platform} · {business.operator}
        </p>
        <h1>{page.title}</h1>
        <p className="legal-intro">{page.description}</p>
        <aside className="legal-draft" aria-label="Publication status">
          <strong>{business.policyStatus}</strong>
          <p>
            Reviewed {business.reviewedOn}. Effective date pending approval.
            Business disclosures and commercial conditions identified below must
            be confirmed before publication.
          </p>
        </aside>
        <nav className="legal-contents" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            {page.sections.map(([title], i) => (
              <li key={title}>
                <a href={`#section-${i + 1}`}>{title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article aria-label={page.title}>
          {page.sections.map(([title, text], i) => (
            <section id={`section-${i + 1}`} key={title}>
              <h2>
                {i + 1}. {title}
              </h2>
              <p>{text}</p>
            </section>
          ))}
        </article>
        <section className="legal-contact" aria-labelledby="legal-support">
          <h2 id="legal-support">Contact {business.platform}</h2>
          <p>
            {business.operator} ·{" "}
            <a href={`mailto:${business.supportEmail}`}>
              {business.supportEmail}
            </a>
          </p>
          <p>
            Include an order reference where relevant. Do not send passwords,
            OTPs, PINs or full payment credentials.
          </p>
        </section>
        <nav className="legal-related" aria-label="Related policies">
          {[
            ...policyLinks,
            ["About Us", "/about-us"],
            ["Contact Us", "/contact-us"],
          ]
            .filter(([, href]) => href !== path)
            .map(([label, href]) => (
              <a key={href} href={href} data-route>
                {label}
              </a>
            ))}
        </nav>
      </main>
      <Footer notify={notify} />
    </>
  );
}
