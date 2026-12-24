import { ensureBackendReady } from "./shared/backend-readiness.js";
﻿import React from "react";
import { createRoot } from "react-dom/client";
import App from "./Router.jsx";
import GlobalLoading from "./shared/GlobalLoading.jsx";
import "./styles.css";
import "./customer/customer.css";
import "./shared/responsive.css";
if (window.location.pathname === "/") {
  ensureBackendReady(false, true).catch(() => {});
}
createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <App />
    <GlobalLoading />
  </React.StrictMode>,
);
