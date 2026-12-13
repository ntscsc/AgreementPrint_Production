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
export async function payOrder(orderId, customer) {
  const { checkout } = await request("/payments/razorpay/order", {
    method: "POST",
    body: { orderId },
  });
  await loadGateway();
  return new Promise((resolve, reject) => {
    let verifying = false,
      settled = false;
    const finish = (value, error) => {
      if (settled) return;
      settled = true;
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
        if (settled) return;
        verifying = true;
        if (result.razorpay_order_id !== checkout.razorpayOrderId) {
          finish(null, new Error("Payment order did not match this checkout."));
          return;
        }
        try {
          const { payment } = await request("/payments/razorpay/verify", {
            method: "POST",
            body: {
              razorpayOrderId: result.razorpay_order_id,
              razorpayPaymentId: result.razorpay_payment_id,
              razorpaySignature: result.razorpay_signature,
            },
          });
          finish(payment);
        } catch (error) {
          finish(null, error);
        }
      },
    });
    gateway.on("payment.failed", async (result) => {
      if (settled || verifying) return;
      verifying = true;
      gateway.close();
      try {
        await request("/payments/razorpay/failure", {
          method: "POST",
          body: {
            razorpayOrderId: checkout.razorpayOrderId,
            code: result.error?.code,
            description: result.error?.description,
          },
        });
        finish({ status: "FAILED" });
      } catch (error) {
        finish(null, error);
      }
    });
    try {
      gateway.open();
    } catch (error) {
      finish(null, error);
    }
  });
}
