import { deliveryFields } from "./delivery.js";

export function checkoutFailure(error) {
  const fields = {};
  let obsolete = false;
  for (const [path, message] of Object.entries(error.fields || {})) {
    const key = path.replace(/^body\./, "");
    if (deliveryFields.includes(key)) fields[key] = message;
    else if (
      /^sender|^deliveryAddressSource$|^deliveryConfirmed$/.test(key) ||
      (key === "body" && /unrecognized key/i.test(message))
    )
      obsolete = true;
  }
  if (obsolete)
    return {
      fields,
      message:
        "The checkout service is using an outdated form. Please contact support so it can be updated.",
    };
  if (error.code === "PAYMENT_GATEWAY_NOT_CONFIGURED")
    return {
      fields,
      message: "Online payment is not configured. Please contact support.",
    };
  if (error.code === "PAYMENT_GATEWAY_ERROR")
    return {
      fields,
      message: "Razorpay could not start or verify this payment. Please retry.",
    };
  if (Object.keys(fields).length)
    return { fields, message: "Check the highlighted delivery details." };
  if (Object.keys(error.fields || {}).length)
    return {
      fields,
      message:
        "Your agreement could not be submitted for payment. Review the agreement details or contact support.",
    };
  return {
    fields,
    message: error.message || "Payment could not be started. Please retry.",
  };
}
