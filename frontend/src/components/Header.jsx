import React from "react";
import { useEffect, useRef, useState } from "react";
import AppBrand from "../shared/AppBrand.jsx";
import { getAccessToken } from "../customer/api.js";
export const navigation = [
  ["Home", "#home"],
  ["How It Works", "#how-it-works"],
  ["Rental Agreement", "#agreements"],
  ["Lease Agreement", "#agreements"],
];
export default function Header({ notify }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    const closeOutside = (event) => {
      if (!menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, [open]);
  return (
    <header className="header" ref={menu} onBlur={(event) => {
      if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <div className="navbar">
        <AppBrand href="/#home" title="Agreement Print.in" />
        <button
          ref={toggle}
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="primary-navigation"
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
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
                href={`/${target}`}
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
          <a href={getAccessToken() ? "/customer/rent-receipts" : "/customer/login?next=%2Fcustomer%2Frent-receipts"} data-route onClick={() => setOpen(false)}>Rent Receipt</a>
        </nav>
        <div className="header-actions">
          <button className="login" onClick={() => notify("Login")}>
            Login
          </button>
          <a className="header-cta" href="/#agreements">
            Create Agreement <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </header>
  );
}
