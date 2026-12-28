import { checkoutFailure } from "./checkout.js";
import { PolicyReferences } from "../legal/Pages.jsx";
import React, { useEffect, useRef, useState } from "react";
import { request } from "../customer/api.js";
import { Shell, useProfile } from "../customer/Pages.jsx";
import {
  Badge,
  Feedback,
  Remote,
  Pairs,
  Pager,
  useApi,
  go,
  money,
  dateTime,
  dateOnly,
  label,
  TYPE_PATH,
  paidOrder,
  saveBlob,
} from "../shared/Operations.jsx";
import { payOrder } from "./payment.js";
import { isSafeTrackingUrl } from "../shared/tracking-url.js";
import "../admin/tracking-url.css";
import DeliveryDetails from "./DeliveryDetails.jsx";
import {
  senderFields,
  deliveryFields,
  emptyDelivery,
  deliveryErrors,
  recipientFields,
  recipientFromAgreement,
  storedDeliveryRegion,
} from "./delivery.js";
import "../shared/operations.css";
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_HREF,
} from "../shared/support.js";
const agreementPreview = (a) =>
  `/customer/agreements/${TYPE_PATH[a.agreementType.code]}/${a.id}/${a.agreementType.code === "CUSTOMIZED_LEGAL" ? "confirmation" : "preview"}`;
function Heading({ title, eyebrow, children }) {
  return (
    <div className="ops-heading">
      <small>{eyebrow}</small>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}
function Fees({ pricing, order, customized = false }) {
  const p = pricing || order;
  return (
    <div className="ops-fees">
      <Pairs
        rows={[
          ["Original amount", money(p?.originalAmount ?? p?.pricingSnapshot?.originalAmount ?? p?.totalAmount)],
          ["Agent-code discount", `-${money(p?.agentCodeDiscount ?? p?.pricingSnapshot?.agentCodeDiscount ?? 0)}`],
          ...(!customized &&
          order?.agreement?.agreementType?.code !== "CUSTOMIZED_LEGAL"
            ? [["Stamp paper cost", money(p?.stampPaperCost)]]
            : []),
          [
            "Preparation charge",
            money(pricing?.serviceFee ?? order?.baseAmount),
          ],
          [
            p?.deliveryRegion
              ? `Courier charge (${label(p.deliveryRegion)})`
              : "Courier charge",
            p?.courierCharge != null
              ? money(p.courierCharge)
              : order
                ? "Not recorded for this historical order"
                : "Calculated from your delivery location",
          ],
        ]}
      />
      {Number(p?.totalAmount) === 1 && Number(p?.agentCodeDiscount ?? p?.pricingSnapshot?.agentCodeDiscount) > 0 && (
        <p>The discount is limited to keep the payable amount at the minimum of INR 1.</p>
      )}
      <div className="ops-fee-total">
        <strong>
          {p?.courierCharge == null && pricing && !p?.frozen
            ? "Agreement Price (courier pending)"
            : "Total Amount Payable"}
        </strong>
        <strong>{money(pricing?.totalAmount ?? order?.totalAmount)}</strong>
      </div>
    </div>
  );
}
function AgreementSummary({ agreement }) {
  const d =
    agreement.houseRentalDetails ||
    agreement.leaseDetails ||
    agreement.shopRentalDetails ||
    agreement.shopLeaseDetails;
  return (
    <div className="ops-summary-grid">
      <div>
        <small>Agreement classification</small>
        <strong>{agreement.agreementType.name}</strong>
      </div>
      <div>
        <small>Reference</small>
        <strong>{agreement.referenceNumber}</strong>
      </div>
      {d && (
        <>
          <div className="ops-wide">
            <small>Property</small>
            <strong>
              {d.propertyAddress || d.shopAddress || "Not entered"}
            </strong>
          </div>
          <div>
            <small>Owner / Lessor</small>
            <strong>{d.landlordName || d.lessorName || "Not entered"}</strong>
          </div>
          <div>
            <small>Tenant / Lessee</small>
            <strong>{d.tenantName || d.lesseeName || "Not entered"}</strong>
          </div>
          <div>
            <small>Term</small>
            <strong>
              {d.leasePeriodYears
                ? `${d.leasePeriodYears} years`
                : d.leasePeriodMonths
                  ? `${d.leasePeriodMonths} months`
                  : "Not entered"}
            </strong>
            <p>
              {dateOnly(d.startDate)} — {dateOnly(d.endDate)}
            </p>
          </div>
        </>
      )}
      {agreement.customizedDetails && (
        <div className="ops-wide">
          <small>Uploaded source</small>
          <strong>
            {agreement.customizedDetails.sourceDocument?.originalFilename ||
              "No source document"}
          </strong>
          <p>{agreement.customizedDetails.description}</p>
        </div>
      )}
    </div>
  );
}
export function Checkout({ agreementId }) {
  const customer = useProfile(),
    record = useApi(`/agreements/${agreementId}`),
    quote = useApi(`/agreements/${agreementId}/pricing`);
  const [code, setCode] = useState(""),
    [referralBusy, setReferralBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [fields, setFields] = useState({}),
    [delivery, setDelivery] = useState(emptyDelivery);

  const lock = useRef(false),
    refLock = useRef(false),
    confirmed = useRef(false);
  const [consent, setConsent] = useState(false);
  const [savedOrder, setSavedOrder] = useState(null);
  const [deliveryQuote, setDeliveryQuote] = useState(null),
    [deliveryQuoteError, setDeliveryQuoteError] = useState(""),
    [quoteBusy, setQuoteBusy] = useState(false),
    [priceRefresh, setPriceRefresh] = useState(0);
  const deliveryFingerprint = JSON.stringify([
    delivery.deliveryRegion,
    delivery.deliveryAddress,
    delivery.deliveryPincode,
    delivery.deliveryCity,
    delivery.deliveryState,
  ]);
  useEffect(() => {
    setDeliveryQuote(null);
    setDeliveryQuoteError("");
    if (!["CHENNAI", "OTHER_DISTRICT"].includes(delivery.deliveryRegion))
      return;
    const controller = new AbortController();
    setQuoteBusy(true);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        deliveryRegion: delivery.deliveryRegion,
      });
      request(`/agreements/${agreementId}/pricing?${params}`, {
        signal: controller.signal,
      })
        .then(({ pricing }) => {
          if (!controller.signal.aborted)
            setDeliveryQuote({ pricing, fingerprint: deliveryFingerprint });
        })
        .catch((e) => {
          if (!controller.signal.aborted) setDeliveryQuoteError(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setQuoteBusy(false);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
      setQuoteBusy(false);
    };
  }, [agreementId, deliveryFingerprint, priceRefresh]);
  useEffect(() => {
    if (record.data) {
      setCode(record.data.agreement.referral?.agentCode || "");
      confirmed.current = record.data.agreement.status !== "DRAFT";
    }
  }, [record.data]);
  useEffect(() => {
    const c = new AbortController();
    const id = record.data?.agreement.order?.id;
    if (id)
      request(`/orders/${id}`, { signal: c.signal })
        .then(({ order }) => {
          setSavedOrder(order);
          const restored = Object.fromEntries(
            [...senderFields, ...deliveryFields, "deliveryAddressSource"].map(
              (key) => [key, order[key] || ""],
            ),
          );
          restored.deliveryRegion = storedDeliveryRegion(order.deliveryRegion);
          setDelivery(restored);
        })
        .catch((e) => {
          if (e.name !== "AbortError") setError(e.message);
        });
    return () => c.abort();
  }, [record.data?.agreement.order?.id]);
  useEffect(() => {
    if (!customer) return;
    setDelivery((current) => ({
      ...current,
      senderName: current.senderName || customer.fullName || "",
      senderMobile: current.senderMobile || customer.mobile || "",
    }));
  }, [customer, savedOrder?.id]);
  const customized =
    record.data?.agreement.agreementType.code === "CUSTOMIZED_LEGAL";
  const a = record.data?.agreement,
    locked = a?.order && a.order.status !== "PENDING_PAYMENT",
    restoringDelivery = !!a?.order && savedOrder?.id !== a.order.id,
    p =
      locked && savedOrder
        ? {
            originalAmount: savedOrder.pricingSnapshot?.originalAmount ?? savedOrder.totalAmount,
            agentCodeDiscount: savedOrder.pricingSnapshot?.agentCodeDiscount ?? "0.00",
            serviceFee: savedOrder.baseAmount,
            stampPaperCost: savedOrder.stampPaperCost,
            totalAmount: savedOrder.totalAmount,
            courierCharge: savedOrder.courierCharge,
            deliveryRegion: savedOrder.deliveryRegion,
            stampPaper: { stampValue: savedOrder.stampPaperValue },
          }
        : deliveryQuote?.fingerprint === deliveryFingerprint
          ? deliveryQuote.pricing
          : quote.data?.pricing;
  const payable =
    !quoteBusy &&
    !deliveryQuoteError &&
    (p?.courierCharge != null || p?.frozen) &&
    p?.totalAmount != null &&
    Number.isFinite(Number(p.totalAmount)) &&
    Number(p.totalAmount) > 0;
  useEffect(() => {
    if (a?.isPaid && a.order) go(`/customer/orders/${a.order.id}`);
  }, [a?.isPaid, a?.order?.id]);
  useEffect(() => {
    if (!customer?.id || savedOrder) return;
    try {
      const region = sessionStorage.getItem(
        `agreement-print.delivery-region:${customer.id}:${agreementId}`,
      );
      if (["CHENNAI", "OTHER_DISTRICT"].includes(region))
        setDelivery((current) => ({
          ...current,
          deliveryRegion: current.deliveryRegion || region,
        }));
    } catch {
      /* Delivery preferences do not determine prices. */
    }
  }, [customer?.id, agreementId, savedOrder?.id]);
  function changeDelivery(key, value) {
    if (key === "deliveryRegion" && customer?.id)
      try {
        sessionStorage.setItem(
          `agreement-print.delivery-region:${customer.id}:${agreementId}`,
          value,
        );
      } catch {
        /* Optional convenience only. */
      }
    const sourceChanged = key === "deliveryAddressSource";
    setDelivery((current) => ({
      ...current,
      ...(sourceChanged ? recipientFromAgreement(a, value) : {}),
      [key]: value,
    }));
    setFields((current) => ({
      ...current,
      ...(sourceChanged ? Object.fromEntries(recipientFields.map((field) => [field, undefined])) : {}),
      [key]: undefined,
      deliveryConfirmed: undefined,
    }));
  }
  async function referral(remove = false) {
    if (refLock.current || busy || locked) return;
    if (!remove && !/^[A-Za-z0-9_-]{2,30}$/.test(code.trim())) {
      if (a.referral) await referral(true);
      setSuccess("");
      setFields({
        agentCode: "Use 2–30 letters, digits, underscores or hyphens.",
      });
      return;
    }
    refLock.current = true;
    setReferralBusy(true);
    setError("");
    setFields({});
    try {
      await request(`/agreements/${agreementId}/referral`, {
        method: remove ? "DELETE" : "PUT",
        ...(remove ? {} : { body: { agentCode: code.trim() } }),
      });
      setSuccess(
        remove
          ? "Referral removed."
          : "Agent code verified. Review the updated total below.",
      );
      setPriceRefresh((n) => n + 1);
      quote.reload();
      setConsent(false);
      record.reload();
    } catch (e) {
      setPriceRefresh((n) => n + 1);
      quote.reload();
      record.reload();
      setConsent(false);
      setError(e.message);
      setFields(e.fields || {});
    } finally {
      refLock.current = false;
      setReferralBusy(false);
    }
  }
  async function pay(e) {
    e.preventDefault();
    if (lock.current || refLock.current || locked || restoringDelivery) return;
    if (!payable) {
      setError(
        "We cannot display the price right now. Please contact support.",
      );
      return;
    }
    const found = deliveryErrors(delivery, undefined, false);
    if (!p?.frozen && !delivery.deliveryAddressSource)
      found.deliveryAddressSource = "Select a delivery address.";
    if (p?.frozen) delete found.deliveryRegion;
    setFields(found);
    if (!consent) {
      setFields({
        ...found,
        confirmation: "Confirm your order details before payment.",
      });
      setError("Confirm your order details before payment.");
      return;
    }
    setFields(found);
    setError("");
    setSuccess("");
    if (Object.keys(found).length) {
      setError("Check the delivery details.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (!confirmed.current) {
        await request(
          `/agreements/${TYPE_PATH[a.agreementType.code]}/${agreementId}/complete`,
          { method: "POST" },
        );
        confirmed.current = true;
      }
      const { order } =
        p?.frozen && savedOrder
          ? { order: savedOrder }
          : await request("/orders", {
              method: "POST",
              body: {
                agreementId,
                reviewToken: p.reviewToken,
                ...(delivery.deliveryAddressSource
                  ? { deliveryAddressSource: delivery.deliveryAddressSource }
                  : {}),
                ...Object.fromEntries(
                  deliveryFields.map((key) => [
                    key,
                    (delivery[key] || "").trim(),
                  ]),
                ),
              },
            });
      setSavedOrder(order);
      if (Number(order.totalAmount) !== Number(p.totalAmount)) {
        setPriceRefresh((n) => n + 1);
        throw new Error(
          "Pricing changed. Review the updated total before payment.",
        );
      }
      try {
        await payOrder(order.id, customer);
      } catch {
        // A lost callback or initiation response requires an authoritative check.
      }
      go(`/customer/orders/${order.id}/payment`);
    } catch (e) {
      if (e.code === "PRICING_CHANGED") setConsent(false);
      if (
        [
          "PRICING_CHANGED",
          "QUOTATION_REQUIRED",
          "PAYMENT_SNAPSHOT_LOCKED",
        ].includes(e.code)
      ) {
        setPriceRefresh((n) => n + 1);
        quote.reload();
      }
      const failure = checkoutFailure(e);
      setError(failure.message);
      setFields(failure.fields);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Shell rental workflow customer={customer}>
      <main className="ops-main checkout-page">
        <Heading
          eyebrow="FINAL ORDER PAYMENT & EXECUTION"
          title="Complete Your Payment"
        >
          Review your order details. Complete payment to initiate agreement
          processing and dispatch.
        </Heading>
        <Feedback error={error} success={success} />
        <Remote state={record}>
          <Remote state={quote}>
            {a && (
              <div className="ops-columns">
                <div>
                  <section className="ops-card">
                    <div className="ops-card-head">
                      <h2>Order Summary</h2>
                      <Badge
                        value={a.displayStatus || a.order?.status || a.status}
                      />
                    </div>
                    <AgreementSummary agreement={a} />
                    <div className="ops-note">
                      {customized
                        ? "The published quotation includes all agreed preparation and stamp requirements. Courier is added separately."
                        : a.agreementType.code === "SHOP_LEASE"
                          ? "The lease advance is agreed between the parties. The amount below covers agreement preparation and stamp paper."
                          : "Rental amounts and security deposits are private covenants between the parties. The amount below is the service and stamp-paper price returned by NetTimeSystems."}
                    </div>
                    {!p?.awaitingShopLeaseApproval && <Fees pricing={p} customized={customized} />}
                    {p?.awaitingShopLeaseApproval && <p>Online ordering is currently unavailable. <a href={CUSTOMER_SUPPORT_HREF}>Contact support for assistance.</a></p>}
                    {p?.awaitingQuotation && (
                      <p>Awaiting confirmation and pricing from our team.</p>
                    )}
                    {quoteBusy && (
                      <p role="status">Calculating delivery charges…</p>
                    )}
                    <Feedback error={deliveryQuoteError} />
                    <button
                      className="ops-link"
                      onClick={() => {
                        setPriceRefresh((n) => n + 1);
                        quote.reload();
                      }}
                    >
                      Refresh pricing / quotation
                    </button>
                  </section>
                  <DeliveryDetails
                    agreement={a}
                    delivery={delivery}
                    fields={fields}
                    frozen={locked || p?.frozen}
                    disabled={busy || locked || p?.frozen || restoringDelivery}
                    onChange={changeDelivery}
                  />
                </div>
                <aside>
                  <section className="ops-card">
                    <h2>Have an Agent Code?</h2>
                    <p>
                      If a property manager or broker referred you, enter their
                      identifier below.
                    </p>
                    <label>
                      Agent / Broker ID
                      <div className="ops-inline">
                        <input
                          aria-label="Agent code"
                          maxLength={30}
                          value={code}
                          disabled={referralBusy || busy || locked}
                          onChange={(e) => setCode(e.target.value)}
                        />
                        <button
                          className="ops-secondary"
                          disabled={referralBusy || busy || locked}
                          onClick={() => referral(false)}
                        >
                          Apply
                        </button>
                      </div>
                    </label>
                    {fields.agentCode && (
                      <p className="ops-field-error">{fields.agentCode}</p>
                    )}
                    {a.referral && (
                      <div className="ops-note">
                        <strong>Code verified: {a.referral.agentCode}</strong>
                        <p>{a.referral.brokerName}</p>
                        <button
                          className="ops-link"
                          disabled={busy || referralBusy || locked}
                          onClick={() => referral(true)}
                        >
                          Remove code
                        </button>
                      </div>
                    )}
                    <small>
                      Optional. You can proceed without an agent code.
                    </small>
                  </section>
                  <section className="ops-card">
                    <h2>Payment Gateway</h2>
                    <p>Secure checkout via Razorpay</p>
                    <div className="ops-note">
                      Choose from the payment methods offered by Razorpay in its
                      checkout window.
                    </div>
                    <div className="ops-fee-total">
                      <span>Payable to Dispatch</span>
                      <strong>{money(p?.totalAmount)}</strong>
                    </div>
                    {!locked && !payable && (
                      <p className="ops-alert" role="alert">
                        {p?.awaitingQuotation
                          ? "A published quotation is required before payment."
                          : deliveryQuoteError ||
                            "Select a delivery region to confirm courier charges and the final payable amount."}
                      </p>
                    )}
                    {!customized && !p?.stampPaper && (
                      <p className="ops-alert">
                        Select stamp paper on the agreement preview first.
                      </p>
                    )}
                    <form onSubmit={pay}>
                      <label className="ops-consent">
                        <input
                          type="checkbox"
                          checked={consent}
                          disabled={busy || locked}
                          aria-invalid={!!fields.confirmation}
                          aria-describedby={
                            fields.confirmation
                              ? "checkout-confirmation-error"
                              : undefined
                          }
                          onChange={(e) => {
                            setConsent(e.target.checked);
                            setFields((current) => ({
                              ...current,
                              confirmation: undefined,
                            }));
                          }}
                        />
                        I confirm the particulars and delivery details and acknowledge the linked terms and policies.
                        Completing a draft locks it against editing.
                      </label>
                      <PolicyReferences payment />
                      {fields.confirmation && (
                        <p
                          id="checkout-confirmation-error"
                          className="ops-field-error"
                          role="alert"
                        >
                          {fields.confirmation}
                        </p>
                      )}
                      {p?.awaitingShopLeaseApproval ? null : locked ? (
                        <a
                          data-route
                          className="ops-primary"
                          href={`/customer/orders/${a.order.id}/payment`}
                        >
                          View Order Status →
                        </a>
                      ) : (
                        <button
                          className="ops-primary"
                          disabled={
                            busy ||
                            referralBusy ||
                            restoringDelivery ||
                            !payable ||
                            (!customized && !p?.stampPaper)
                          }
                        >
                          {busy
                            ? "Processing payment…"
                            : `Pay ${money(p?.totalAmount)} via Razorpay →`}
                        </button>
                      )}
                    </form>
                    <a
                      className="ops-back"
                      href={agreementPreview(a)}
                      data-route
                    >
                      ←{" "}
                      {customized
                        ? "Return to Document Confirmation"
                        : "Return to Agreement Preview"}
                    </a>
                  </section>
                </aside>
              </div>
            )}
          </Remote>
        </Remote>
      </main>
    </Shell>
  );
}
function usePaymentRecovery(order, customer, reload) {
  const orderId = order?.id, paid = paidOrder(order);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [status, setStatus] = useState("PENDING");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (paid || order?.status !== "PENDING_PAYMENT") return;
    setStatus("PENDING");
    let timer, stopped = false, attempts = 0;
    async function check() {
      try {
        const result = await request("/payments/razorpay/status", { method: "POST", body: { orderId } });
        if (stopped) return;
        if (result.status === "LOCKED") {
          const current = await request("/orders/" + orderId);
          if (stopped) return;
          if (current.order.status === "PENDING_PAYMENT" && !paidOrder(current.order)) {
            setStatus("UNAVAILABLE");
            return;
          }
          reload();
          return;
        }
        if (["FAILED", "READY"].includes(result.status)) {
          try { window.sessionStorage?.removeItem("payment-pending:" + orderId); } catch { /* Private browsing */ }
          setStatus(result.status);
          return;
        }
        setStatus("PENDING");
      } catch {
        if (stopped) return;
        const snapshot = await request("/orders/" + orderId).catch(() => null);
        if (stopped) return;
        if (paidOrder(snapshot?.order)) { reload(); return; }
        setStatus("UNAVAILABLE");
      }
      if (++attempts < 8) timer = setTimeout(check, Math.min(10000, attempts * 2500));
    }
    check();
    return () => { stopped = true; clearTimeout(timer); };
  }, [orderId, order?.status, paid, revision, reload]);

  function checkAgain() {
    setStatus("PENDING");
    refresh(n => n + 1);
  }
  async function retry() {
    if (running.current || !orderId || !["READY", "FAILED"].includes(status)) return;
    running.current = true;
    setBusy(true);
    try {
      await payOrder(orderId, customer, true);
    } catch {
      // A lost response can follow a capture. Always reconcile with the server.
    } finally {
      running.current = false;
      setBusy(false);
      checkAgain();
    }
  }
  return { status, retry, busy, checkAgain };
}

export function PaymentResult({ orderId }) {
  const customer = useProfile(),
    state = useApi(`/orders/${orderId}`),
    order = state.data?.order?.id === orderId ? state.data.order : null,
    paid = paidOrder(order);
  const { status, retry, busy, checkAgain } = usePaymentRecovery(order, customer, state.reload);
  return (
    <Shell workflow customer={customer}>
      <main className="ops-main result-page">
        <div className="ops-result-card">
          {state.error && <p role="alert">We are unable to confirm your payment at the moment. Please check your order status before trying again.</p>}
          <Remote state={state}>
            {order && (
              <>
                <div className={`ops-result-icon ${paid ? "is-paid" : ""}`}>
                  <img
                    src={
                      paid
                        ? "/assets/operations/payment-success.png"
                        : "/assets/workflow/ledger.png"
                    }
                    alt=""
                    width={paid ? 30 : 18}
                    height={paid ? 30 : 20}
                  />
                </div>
                <small>
                  {paid
                    ? "TRANSACTION COMPLETED"
                    : order.status === "CANCELLED"
                      ? "ORDER CANCELLED"
                      : "PAYMENT STATUS"}
                </small>
                <h1>
                  {paid
                    ? "Payment Successful"
                    : order.status === "CANCELLED"
                      ? "Order Cancelled"
                      : status === "FAILED"
                        ? "Payment Failed"
                        : status === "READY" ? "Payment Cancelled" : status === "UNAVAILABLE" ? "Check Payment Status" : "Payment Pending"}
                </h1>
                <p>
                  {paid
                    ? "Payment successful. Your order has been confirmed."
                    : order.status === "CANCELLED" ? "Check the order details or contact support."
                    : status === "FAILED" ? "Payment unsuccessful. You may retry your payment."
                    : status === "UNAVAILABLE" ? "We are unable to confirm your payment at the moment. Please check your order status before trying again."
                    : status === "READY" ? "Your payment was not completed. You can continue with your existing order whenever you are ready."
                    : "We are verifying your payment. Please do not make another payment."}
                </p>
                <div className="ops-note">
                  <Pairs
                    rows={[
                      ["Order ID", order.orderNumber],
                      [
                        "Payment Status",
                        <Badge
                          value={
                            paid ? "COMPLETED" : status === "READY" ? "CANCELLED" : status === "FAILED" ? "FAILED" : "PENDING"
                          }
                        />,
                      ],
                      ["Agreement Type", order.agreement?.agreementType?.name],
                      ["Order Status", <Badge value={order.status} />],
                    ]}
                  />
                </div>
                <Fees order={order} />
                {order.status === "PENDING_PAYMENT" && ["READY", "FAILED"].includes(status) && (
                  <button className="ops-primary" disabled={busy} onClick={retry}>
                    {busy ? "Opening checkout..." : "Retry Payment"}
                  </button>
                )}
                <a className={["READY", "FAILED"].includes(status) && !paid ? "ops-back" : "ops-primary"}
                  href={`/customer/orders/${order.id}`} data-route>
                  Track Order
                </a>
                {!paid && order.status === "PENDING_PAYMENT" && <button className="ops-link" disabled={busy} onClick={() => { state.reload(); checkAgain(); }}>
                  Check Payment Status
                </button>}
                <PolicyReferences payment />
              </>
            )}
          </Remote>
        </div>
      </main>
    </Shell>
  );
}
export function OrderTracking({ orderId }) {
  const customer = useProfile(),
    orderState = useApi(orderId ? `/orders/${orderId}` : null),
    tracking = useApi(orderId ? `/orders/${orderId}/tracking` : null),
    [page, setPage] = useState(1),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const list = useApi(
    !orderId
      ? `/orders?page=${page}&limit=10${status ? `&status=${status}` : ""}`
      : null,
  );
  const order = orderState.data?.order,
    agreement = useApi(order ? `/agreements/${order.agreement.id}` : null);
  const recovery = usePaymentRecovery(order?.id === orderId ? order : null, customer, orderState.reload);
  async function download(doc) {
    try {
      await saveBlob(
        await request(`/documents/${doc.id}/download`, { binary: true }),
        doc.originalFilename,
      );
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Shell rental workflow customer={customer}>
      <main className="ops-main tracking-page">
        <Heading
          eyebrow="MY AGREEMENTS / ORDER DETAILS"
          title={orderId ? "Track Your Order" : "My Orders"}
        />
        <Feedback error={error} />
        {!orderId ? (
          <section className="ops-card">
            <label>
              Order status
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All orders</option>
                {[
                  "PENDING_PAYMENT",
                  "PAYMENT_CONFIRMED",
                  "PROCESSING",
                  "PRINTED",
                  "DISPATCHED",
                  "DELIVERED",
                  "CANCELLED",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <Remote state={list}>
              {list.data?.orders.length ? (
                <div className="ops-table-scroll" role="region" aria-label="Customer orders table. Use arrow keys to scroll." tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Agreement</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Total</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data?.orders.map((o) => (
                        <tr key={o.id}>
                          <td>{o.orderNumber}</td>
                          <td>{o.agreement?.agreementType?.name}</td>
                          <td>{dateTime(o.createdAt)}</td>
                          <td>
                            <Badge value={o.status} />
                          </td>
                          <td>{money(o.totalAmount)}</td>
                          <td>
                            <a
                              data-route
                              className="ops-link"
                              href={`/customer/orders/${o.id}`}
                            >
                              Track Order →
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  {status
                    ? "No orders match this status."
                    : "No orders booked yet. You have no orders to track yet."}{" "}
                  <a href="/customer/dashboard" data-route>
                    Create an agreement
                  </a>{" "}
                  to get started.
                </p>
              )}
              <Pager
                pagination={list.data?.pagination}
                page={page}
                onPage={setPage}
              />
            </Remote>
          </section>
        ) : (
          <Remote state={orderState}>
            {order && (
              <>
                <section className="ops-card ops-order-strip">
                  {[
                    ["Order identifier", order.orderNumber],
                    ["Ordered date", dateTime(order.createdAt)],
                    [
                      "Settlement",
                      <Badge
                        value={
                          paidOrder(order)
                            ? "COMPLETED"
                            : order.status === "PENDING_PAYMENT" ? "PENDING" : order.payments?.[0]?.status || "PENDING"
                        }
                      />,
                    ],
                    ["Agreement", order.agreement?.agreementType?.name],
                    ...(order.agreement?.agreementType?.code ===
                    "CUSTOMIZED_LEGAL"
                      ? []
                      : [["Stamp paper", order.stampPaperLabel]]),
                    ["Courier", order.courierName || "Not assigned"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <small>{k}</small>
                      <strong>{v || "—"}</strong>
                    </div>
                  ))}
                </section>
                <section className="ops-card">
                  <div className="ops-card-head">
                    <h2>Current Order Status</h2>
                    <Badge value={order.status} />
                    <button
                      className="ops-link"
                      onClick={() => {
                        orderState.reload();
                        tracking.reload();
                      }}
                    >
                      Refresh
                    </button>
                  </div>
                  <Remote state={tracking}>
                    <ol className="ops-timeline">
                      <li className="done">
                        <span>✓</span>
                        <strong>Order Placed</strong>
                        <small>{dateTime(order.createdAt)}</small>
                      </li>
                      {tracking.data?.tracking.steps.map((s, i) => (
                        <li
                          key={s.status}
                          className={
                            s.status === order.status
                              ? "current"
                              : s.completed
                                ? "done"
                                : ""
                          }
                        >
                          <span>{s.completed ? "✓" : i + 2}</span>
                          <strong>{label(s.status)}</strong>
                          <small>
                            {s.at
                              ? dateTime(s.at)
                              : s.completed
                                ? "?"
                                : "Pending"}
                          </small>
                        </li>
                      ))}
                    </ol>
                    {order.status === "CANCELLED" && (
                      <p className="ops-alert">
                        This order has been cancelled.
                      </p>
                    )}
                  </Remote>
                </section>
                <section className="ops-card customer-delivery-tracking">
                  <h2>Track Your Delivery</h2>
                  {order.courierName && order.trackingNumber ? (
                    <dl>
                      <dt>Courier Name</dt><dd>{order.courierName}</dd>
                      <dt>POD ID / Tracking Number</dt><dd>{order.trackingNumber}</dd>
                    </dl>
                  ) : isSafeTrackingUrl(order.trackingUrl) ? (
                    <>
                      <p>
                        Your delivery tracking link is available. Track the
                        shipment of your physical agreement using the link
                        below.
                      </p>
                      <a
                        className="ops-primary"
                        href={order.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Track Courier / Dunzo
                      </a>
                    </>
                  ) : (
                    <>
                      <strong>Tracking details pending</strong>
                      <p>
                        The delivery tracking details will appear here once provided
                        provided by our team.
                      </p>
                    </>
                  )}
                </section>
                <div className="ops-columns">
                  <div>
                    <section className="ops-card">
                      <h2>Agreement Parameters</h2>
                      <Remote state={agreement}>
                        {agreement.data && (
                          <AgreementSummary
                            agreement={agreement.data.agreement}
                          />
                        )}
                      </Remote>
                    </section>
                    <section className="ops-card">
                      <h2>Delivery &amp; Documents</h2>
                      <p>
                        {[
                          order.deliveryAddress,
                          order.deliveryCity,
                          order.deliveryState,
                          order.deliveryPincode,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                      <Pairs
                        rows={[
                          ["Courier", order.courierName],
                          ["Tracking Number", order.trackingNumber],
                        ]}
                      />
                      {order.documents?.length ? (
                        order.documents
                          .filter(
                            (d) =>
                              d.documentType !== "GENERATED_AGREEMENT" &&
                              d.documentType !== "CUSTOMIZED_SOURCE",
                          )
                          .map((d) => (
                            <button
                              key={d.id}
                              className="ops-secondary"
                              onClick={() => download(d)}
                            >
                              Download {d.originalFilename}
                            </button>
                          ))
                      ) : (
                        <p>Documents will appear here when available.</p>
                      )}
                    </section>
                  </div>
                  <aside>
                    <section className="ops-card">
                      <h2>Order Ledger</h2>
                      <Pairs
                        rows={[
                          [
                            "Gateway reference",
                            order.payments?.find(
                              (p) => p.status === "COMPLETED",
                            )?.razorpayPaymentId,
                          ],
                          [
                            "Payment channel",
                            order.payments?.find(
                              (p) => p.status === "COMPLETED",
                            )?.paymentMethod,
                          ],
                          ["Settlement date", dateTime(order.paidAt)],
                          ["Broker reference", order.referralCode],
                        ]}
                      />
                      <Fees order={order} />
                      {order.status === "PENDING_PAYMENT" && (
                        <p role="status">
                          {recovery.status === "READY" ? "Payment cancelled. You can retry on this order."
                            : recovery.status === "FAILED" ? "Payment failed. You can retry on this order."
                            : recovery.status === "UNAVAILABLE" ? "We could not verify the payment. Check its status before paying again."
                            : "Payment verification is in progress. Please do not pay again."}
                        </p>
                      )}
                      {order.status === "PENDING_PAYMENT" && (
                        ["READY", "FAILED"].includes(recovery.status) ?
                          <button className="ops-primary" disabled={recovery.busy} onClick={recovery.retry}>
                            {recovery.busy ? "Opening checkout..." : "Retry Payment"}
                          </button> :
                          <a className="ops-primary" href={`/customer/orders/${order.id}/payment`} data-route>Check Payment Status</a>
                      )}
                    </section>
                    <section className="ops-card">
                      <h2>Need Help With Your Order?</h2>
                      <p>
                        Contact support with your order reference.{" "}
                        <a href={CUSTOMER_SUPPORT_HREF}>
                          {CUSTOMER_SUPPORT_EMAIL}
                        </a>
                      </p>
                      <a className="ops-primary" href={CUSTOMER_SUPPORT_HREF}>
                        Contact Desk Support
                      </a>
                    </section>
                  </aside>
                </div>
              </>
            )}
          </Remote>
        )}
      </main>
    </Shell>
  );
}
