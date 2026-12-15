import React from "react";
import { navigation } from "./Header.jsx";
import { business, policyLinks } from "../legal/business.js";
export default function Footer({ notify }) {
  return (
    <footer className="footer" id="contact">
      <div className="container">
        <div className="footer-top">
          <div>
            <a className="brand" href="/#home">
              {business.operator}
            </a>
            <p>Simple online rental and lease agreement preparation.</p>
          </div>
          <nav aria-label="Footer navigation">
            {navigation.map(([label, target]) =>
              target.startsWith("#") ? (
                <a key={label} href={`/${target}`}>
                  {label}
                </a>
              ) : (
                <button key={label} onClick={() => notify(label)}>
                  {label}
                </button>
              ),
            )}
            <a href="/about-us" data-route>About Us</a>
            <a href="/contact-us" data-route>Contact Us</a>
          </nav>
          <nav className="footer-policy-links" aria-label="Legal and policies">
            <h2>Legal &amp; Policies</h2>
            {policyLinks.map(([label, href]) => <a key={href} href={href} data-route>{label}</a>)}
          </nav>
        </div>
        <div className="footer-bottom">
          <p>© {business.operator}. All rights reserved.</p>
          <div>
            <a href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
