import React from "react";
import "./app-brand.css";

export default function AppBrand({ className = "", subtitle, title = "AgreementPrint.in", ...props }) {
  return (
    <a {...props} className={`app-brand ${className}`}>
      <img
        className="app-brand-logo"
        src="/assets/logo.jpeg"
        alt=""
        width="315"
        height="166"
      />
      <span className="app-brand-copy">
        <span className="app-brand-title">{title}</span>
        {subtitle && <small className="app-brand-subtitle">{subtitle}</small>}
      </span>
    </a>
  );
}
