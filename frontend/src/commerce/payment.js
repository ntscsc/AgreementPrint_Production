import { request } from "../customer/api.js";
let scriptPromise;
function loadGateway() {
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise)
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      let timer;
      const fail = () => {
        clearTimeout(timer);
        scriptPromise = null;
        s.remove();
        reject(
          new Error("Could not load the payment gateway. Please try again."),
        );
      };
      s.onload = () => {
        if (window.Razorpay) {
          clearTimeout(timer);
          resolve();
        } else fail();
      };
      s.onerror = fail;
      timer = setTimeout(fail, 15000);
      document.head.append(s);
    });
  return scriptPromise;
}
export async function payOrder(orderId, customer, serverChecked = false) {
  const attemptKey = "payment-pending:" + orderId;
  try {
    if (!serverChecked && window.sessionStorage?.getItem(attemptKey)) return { status: "PENDING" };
  } catch {
    // Storage can be unavailable in a private browsing context. The server still checks the order.
  }
  const { checkout } = await request("/payments/razorpay/order", {
    method: "POST",
    body: { orderId },
  });
  await loadGateway();
  return new Promise((resolve, reject) => {
    const pending = () => {
      try { window.sessionStorage?.setItem(attemptKey, "1"); } catch {
        // An unavailable tab store must not suppress the status screen.
      }
      finish({ status: "PENDING" });
    };
    let verifying = false, settled = false, verificationTimer, checkoutTimer;
    const finish = (value, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(verificationTimer);
      clearTimeout(checkoutTimer);
      if (error) reject(error);
      else resolve(value);
    };
    const gateway = new window.Razorpay({
      key: checkout.keyId,
      amount: checkout.amount,
      currency: checkout.currency,
      order_id: checkout.razorpayOrderId,
      name: "NetTimeSystems",
      prefill: {
        name: customer?.fullName,
        email: customer?.email,
        contact: customer?.mobile,
      },
      modal: {
        ondismiss: () => {
          if (!verifying && !settled) {
            request("/payments/razorpay/failure", {
              method: "POST",
              body: {
                razorpayOrderId: checkout.razorpayOrderId,
                code: "CHECKOUT_DISMISSED",
              },
            }).catch(() => {});
            finish({ status: "DISMISSED" });
          }
        },
      },
      handler: async (result) => {
        if (settled || verifying) return;
        verifying = true;
        if (result.razorpay_order_id !== checkout.razorpayOrderId) {
          finish(null, new Error("Payment order did not match this checkout."));
          return;
        }
        // A slow verification response must not leave the customer trapped in Checkout.
        verificationTimer = setTimeout(pending, 15000);
        try {
          const { payment } = await request("/payments/razorpay/verify", {
            method: "POST",
            body: {
              razorpayOrderId: result.razorpay_order_id,
              razorpayPaymentId: result.razorpay_payment_id,
              razorpaySignature: result.razorpay_signature,
            },
          });
          if (payment.status === "COMPLETED") finish(payment);
          else pending();
        } catch {
          pending();
        }
      },
    });
    gateway.on("payment.failed", () => {
      if (settled || verifying) return;
      verifying = true;
      pending();
      gateway.close?.();
    });
    try {
      gateway.open();
      // A signed webhook may have been the only callback. A paid local order
      // is sufficient to leave the modal, but never to re-open it.
      let probes = 0;
      async function checkCapture() {
        if (settled || verifying) return;
        const snapshot = await request("/orders/" + orderId).catch(() => null);
        if (settled || verifying) return;
        if (snapshot?.order?.paidAt) {
          finish({ status: "COMPLETED" });
          gateway.close?.();
          return;
        }
        if (++probes < 8) checkoutTimer = setTimeout(checkCapture, 10000);
      }
      if (!settled) checkoutTimer = setTimeout(checkCapture, 10000);
    } catch (error) {
      finish(null, error);
    }
  });
}
