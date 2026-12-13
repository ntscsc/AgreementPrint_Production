import React from "react";
import { createRoot } from "react-dom/client";
import App from "./Router.jsx";
import "./styles.css";
import "./customer/customer.css";
createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
