export const senderFields = [
  "senderName",
  "senderMobile",
  "senderAddress",
  "senderCity",
  "senderState",
  "senderPincode",
];
export const deliveryRegions = ["CHENNAI", "OTHER_DISTRICT"];
export const storedDeliveryRegion = (region) =>
  region === "WITHIN_CHENNAI"
    ? "CHENNAI"
    : region === "OUTSIDE_CHENNAI"
      ? "OTHER_DISTRICT"
      : deliveryRegions.includes(region)
        ? region
        : "";
export const deliveryFields = [
  "deliveryRegion",
  "recipientName",
  "recipientMobile",
  "deliveryAddress",
  "deliveryCity",
  "deliveryState",
  "deliveryPincode",
];
export const recipientFields = [
  "recipientName",
  "recipientMobile",
  "deliveryAddress",
  "deliveryCity",
  "deliveryState",
  "deliveryPincode",
];
export const emptyDelivery = () =>
  Object.fromEntries(
    [...senderFields, ...deliveryFields, "deliveryAddressSource"].map((key) => [
      key,
      "",
    ]),
  );
export function validDeliveryMobile(value) {
  const text = String(value || "").trim();
  if (!/^\+?[0-9][0-9 ()-]*$/.test(text) || text.length > 20) return false;
  const digits = text.replace(/\D/g, "");
  return /^(?:91)?[6-9]\d{9}$/.test(digits);
}
export function deliveryErrors(delivery, confirmed, includeSender = false) {
  const errors = {};
  for (const key of includeSender
    ? [...senderFields, ...deliveryFields]
    : deliveryFields) {
    const text = String(delivery[key] || "").trim();
    if (key === "deliveryRegion") {
      if (!deliveryRegions.includes(text))
        errors[key] =
          "Select Chennai or Other District for the delivery address.";
    } else if (key.endsWith("Mobile")) {
      if (!validDeliveryMobile(text))
        errors[key] = "Enter a valid Indian mobile number.";
    } else if (key.endsWith("Pincode")) {
      if (!/^[1-9]\d{5}$/.test(text))
        errors[key] = "Enter a valid 6-digit Indian PIN code.";
    } else {
      const min = key.endsWith("Address") ? 5 : 2;
      const max = key.endsWith("Address")
        ? 500
        : key.endsWith("Name")
          ? 200
          : 100;
      if (text.length < min || text.length > max)
        errors[key] = `Enter ${min}–${max} characters.`;
    }
  }
  return errors;
}
export function recipientFromAgreement(agreement, source) {
  const details =
    agreement?.houseRentalDetails ||
    agreement?.leaseDetails ||
    agreement?.shopRentalDetails ||
    agreement?.shopLeaseDetails ||
    {};
  const saved = details.wordParticulars || {};
  const result = Object.fromEntries(recipientFields.map((key) => [key, ""]));
  if (source === "OWNER" || source === "TENANT") {
    const owner = source === "OWNER";
    result.recipientName = owner
      ? details.landlordName || details.lessorName || ""
      : details.tenantName || details.lesseeName || "";
    const contact = owner
      ? details.landlordContact || details.lessorContact
      : details.tenantContact || details.lesseeContact;
    result.recipientMobile = validDeliveryMobile(contact) ? contact : "";
    result.deliveryAddress =
      (owner ? details.ownerAddress : details.tenantAddress) || "";
    const prefix = owner ? "owner" : "tenant";
    result.deliveryCity = saved[prefix + "City"] || "";
    result.deliveryState = saved[prefix + "State"] || "";
    result.deliveryPincode = saved[prefix + "Pincode"] || "";
  } else if (source === "PROPERTY") {
    const values = [
      details.doorNumber,
      details.street,
      details.locality,
      details.district === details.city ? "" : details.district,
    ].filter(Boolean);
    result.deliveryAddress =
      [...new Set(values.map((value) => String(value).trim()))].join(", ") ||
      details.propertyAddress ||
      details.shopAddress ||
      "";
    result.deliveryCity = details.city || "";
    result.deliveryState = details.state || "";
    result.deliveryPincode = details.pincode || "";
    result.recipientName = saved.propertyRecipient || "";
    result.recipientMobile = saved.propertyMobile || "";
  }
  return result;
}
