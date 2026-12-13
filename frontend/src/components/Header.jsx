import React from "react";
import { useState } from "react";
export const navigation = [
  ["Home", "#home"],
  ["How It Works", "#how-it-works"],
  ["Rental Agreement", "#agreements"],
  ["Lease Agreement", "#agreements"],
];
export default function Header({ notify }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="header">
      <div className="navbar">
        <a className="brand" href="#home">
          Net Time Systems
        </a>
        <button
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="primary-navigation"
          onClick={() => setOpen(!open)}
        >
          Menu
        </button>
        <nav
          id="primary-navigation"
          className={open ? "navigation is-open" : "navigation"}
          aria-label="Main navigation"
        >
          {navigation.map(([label, target], i) =>
            target.startsWith("#") ? (
              <a
                key={label}
                href={target}
                className={i === 0 ? "active" : ""}
                onClick={() => setOpen(false)}
              >
                {label}
              </a>
            ) : (
              <button
                key={label}
                onClick={() => {
                  notify(label);
                  setOpen(false);
                }}
              >
                {label}
              </button>
            ),
          )}
        </nav>
        <div className="header-actions">
          <button className="login" onClick={() => notify("Login")}>
            Login
          </button>
          <a className="header-cta" href="#agreements">
            Create Agreement <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </header>
  );
}
