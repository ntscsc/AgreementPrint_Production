import Pricing from "./admin/Pricing.jsx";
import PublicPage from "./legal/Pages.jsx";
import { pages as publicPages } from "./legal/content.js";
import { CustomizedRequest } from "./admin/CustomizedRequests.jsx";
import Collection from "./customer/Collection.jsx";
import RentReceipts from "./customer/RentReceipts.jsx";
import React, { useEffect, useState } from "react";
import {
  AgreementForm,
  AgreementPreview,
  CustomUpload,
  CustomConfirmation,
} from "./customer/Workflow.jsx";
import { Checkout, PaymentResult, OrderTracking } from "./commerce/Pages.jsx";
import { AdminGate, AdminDashboard, AdminOrder } from "./admin/Pages.jsx";
import { Authentication, GoogleCallback } from "./auth/Pages.jsx";
import { RoleGate } from "./auth/Gates.jsx";
import LandingPage from "./App.jsx";
import { trackVisit } from "./shared/visitor.js";
import { usePageFocus } from "./shared/usePageFocus.js";
import { useIndexing } from "./shared/useIndexing.js";
import { Dashboard, RentalForm } from "./customer/Pages.jsx";

export function navigate(to, replace = false) {
  window.history[replace ? "replaceState" : "pushState"]({}, "", to);
  window.dispatchEvent(new Event("app:navigate"));
}
export default function Router() {
  const [location, setLocation] = useState(
    window.location.pathname + window.location.search,
  );
  const path = location.split("?")[0];
  useIndexing(path);
  usePageFocus(location);
  useEffect(() => {
    if (path !== "/" && path !== "/customer" && !path.startsWith("/customer/")) return;
    let lastActivity = Date.now();
    const activity = () => { lastActivity = Date.now(); };
    const update = () => {
      if (!document.hidden && Date.now() - lastActivity < 120000) trackVisit(path);
    };
    const events = ["pointerdown", "keydown", "scroll", "pointermove"];
    events.forEach(name => window.addEventListener(name, activity));
    const visible = () => {
      if (!document.hidden) {
        activity();
        update();
      }
    };
    document.addEventListener("visibilitychange", visible);
    update();
    const timer = window.setInterval(update, 90000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      events.forEach(name => window.removeEventListener(name, activity));
    };
  }, [path]);
  useEffect(() => {
    const update = () => {
      setLocation(window.location.pathname + window.location.search);
      window.scrollTo(0, 0);
      setTimeout(() => {
        if (window.location.hash)
          document
            .getElementById(window.location.hash.slice(1))
            ?.scrollIntoView();
      }, 0);
    };
    window.addEventListener("popstate", update);
    window.addEventListener("app:navigate", update);
    const click = (event) => {
      const a = event.target.closest("a[data-route]");
      if (
        !a ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      navigate(a.getAttribute("href"));
    };
    document.addEventListener("click", click);
    return () => {
      window.removeEventListener("popstate", update);
      window.removeEventListener("app:navigate", update);
      document.removeEventListener("click", click);
    };
  }, []);
  const publicPath = path.replace(/\/$/, "");
  if (Object.hasOwn(publicPages, publicPath)) return <PublicPage key={publicPath} path={publicPath} />;
  if (path === "/customer/login" || path === "/customer/signup")
    return <Authentication key={path} signup={path.endsWith("signup")} />;
  if (path === "/admin/login") return <Authentication role="admin" />;
  if (path === "/auth/customer/google/callback") return <GoogleCallback />;
  if (path === "/admin/pricing")
    return (
      <AdminGate>
        <Pricing />
      </AdminGate>
    );
  const customizedRequest = path.match(
    /^\/admin\/customized-requests\/([^/]+)\/?$/,
  );
  if (customizedRequest)
    return (
      <AdminGate>
        <CustomizedRequest
          key={customizedRequest[1]}
          agreementId={customizedRequest[1]}
        />
      </AdminGate>
    );
  if (path === "/admin" || path === "/admin/dashboard")
    return (
      <AdminGate>
        <AdminDashboard key={location} />
      </AdminGate>
    );
  if (path === "/customer/rent-receipts" || path === "/customer/rent-receipts/")
    return (
      <RoleGate>
        <RentReceipts />
      </RoleGate>
    );
  const adminOrder = path.match(/^\/admin\/orders\/([^/]+)\/?$/);
  if (adminOrder)
    return (
      <AdminGate>
        <AdminOrder key={adminOrder[1]} orderId={adminOrder[1]} />
      </AdminGate>
    );
  const checkout = path.match(/^\/customer\/agreements\/([^/]+)\/payment\/?$/);
  if (checkout)
    return (
      <RoleGate>
        <Checkout key={checkout[1]} agreementId={checkout[1]} />
      </RoleGate>
    );
  const order = path.match(
    /^\/customer\/orders(?:\/([^/]+))?(?:\/(payment))?\/?$/,
  );
  if (order)
    return (
      <RoleGate>
        {order[2] ? (
          <PaymentResult key={order[1]} orderId={order[1]} />
        ) : (
          <OrderTracking key={order[1] || "list"} orderId={order[1]} />
        )}
      </RoleGate>
    );
  if (
    path === "/customer" ||
    path === "/customer/" ||
    path === "/customer/dashboard"
  )
    return (
      <RoleGate>
        <Dashboard />
      </RoleGate>
    );
  const flow = path.match(
    /^\/customer\/agreements\/(house-rental|lease|shop-rental|shop-lease|customized-legal)(?:\/([^/]+))?(?:\/(preview|confirmation))?\/?$/,
  );
  if (flow && flow[1] !== "customized-legal" && !flow[3])
    return (
      <RoleGate>
        <Collection
          key={flow[1] + (flow[2] || "new")}
          type={flow[1]}
          agreementId={flow[2]}
        />
      </RoleGate>
    );
  if (flow && (flow[1] !== "house-rental" || flow[3])) {
    const [, type, agreementId, preview] = flow;
    const Component = preview
      ? type === "customized-legal"
        ? CustomConfirmation
        : AgreementPreview
      : type === "customized-legal"
        ? CustomUpload
        : AgreementForm;
    return (
      <RoleGate>
        <Component
          key={`${type}-${agreementId || "new"}-${preview || "form"}`}
          type={type}
          agreementId={agreementId}
        />
      </RoleGate>
    );
  }
  const match = path.match(
    /^\/customer\/agreements\/house-rental(?:\/([^/]+))?\/?$/,
  );
  if (match)
    return (
      <RoleGate>
        <RentalForm key={match[1] || "new"} agreementId={match[1]} />
      </RoleGate>
    );
  if (path === "/") return <LandingPage />;
  return (
    <div className="customer-app">
      <main className="customer-main">
        <h1>Page not found</h1>
        <a href="/" data-route>
          Return home
        </a>
      </main>
    </div>
  );
}
