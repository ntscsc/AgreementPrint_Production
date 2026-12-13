import React from "react";
import { navigation } from "./Header.jsx";
export default function Footer({ notify }) {
  return (
    <footer className="footer" id="contact">
      <div className="container">
        <div className="footer-top">
          <div>
            <a className="brand" href="#home">
              Net Time Systems
            </a>
            <p>Simple online rental and lease agreement preparation.</p>
          </div>
          <nav aria-label="Footer navigation">
            {[...navigation, ["Contact", "Contact"]].map(([label, target]) =>
              target.startsWith("#") ? (
                <a key={label} href={target}>
                  {label}
                </a>
              ) : (
                <button key={label} onClick={() => notify(label)}>
                  {label}
                </button>
              ),
            )}
          </nav>
        </div>
        <div className="footer-bottom">
          <p>© Net Time Systems. All rights reserved.</p>
          <div>
            <button onClick={() => notify("Privacy Policy")}>
              Privacy Policy
            </button>
            <button onClick={() => notify("Terms of Service")}>
              Terms of Service
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
