export const modes = ["Cash", "UPI", "Bank Transfer", "Cheque", "Other"];
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function validDate(v) {
  const d = new Date(v + "T00:00:00Z");
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    v >= "1900-01-01" &&
    v <= "2100-12-31" &&
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === v
  );
}
export function paise(v) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(v)) return 0;
  const [whole, part = ""] = v.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
export const currency = (v) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    v / 100,
  );
export const monthLabel = (m) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
export const dateLabel = (d) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export function receiptMonths(start, end) {
  if (!validDate(start) || !validDate(end) || end < start) return [];
  const first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
  const last = Number(end.slice(0, 4)) * 12 + Number(end.slice(5, 7)) - 1;
  if (last - first >= 12) return [];
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const year = Math.floor((first + i) / 12),
      month = ((first + i) % 12) + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const beginning = key + "-01",
      ending = key + "-" + new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      month: key,
      start: start > beginning ? start : beginning,
      end: end < ending ? end : ending,
      partial: start > beginning || end < ending,
    };
  });
}
export function validateReceipt(form, payments) {
  const e = {};
  for (const field of [
    "tenantName",
    "ownerName",
    "ownerAddress",
    "propertyAddress",
  ]) {
    if (!form[field].trim()) e[field] = "This field is required.";
    else if (form[field].length > (field.endsWith("Address") ? 1000 : 200))
      e[field] = "This value is too long.";
  }
  for (const field of ["tenantMobile", "ownerMobile"])
    if (form[field] && !/^(?:\+91[ -]?)?[6-9]\d{9}$/.test(form[field]))
      e[field] = "Enter a valid Indian mobile number.";
  if (form.ownerPan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(form.ownerPan))
    e.ownerPan = "Enter a valid PAN format (ABCDE1234F).";
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
    e.email = "Enter a valid email address.";
  if (!paise(form.monthlyRent))
    e.monthlyRent = "Enter a positive amount with up to two decimals.";
  if (!validDate(form.startDate)) e.startDate = "Enter a valid start date.";
  if (!validDate(form.endDate)) e.endDate = "Enter a valid end date.";
  const months = receiptMonths(form.startDate, form.endDate);
  if (!months.length && !e.startDate && !e.endDate)
    e.endDate =
      "End date must follow start date; select at most 12 calendar months.";
  if (!payments.some((p) => p.confirmed))
    e.payments = "Confirm at least one actual monthly payment.";
  payments.forEach((p, i) => {
    if (!p.confirmed) return;
    if (!paise(p.amount))
      e[`payments.${i}.amount`] =
        "Enter the actual amount paid with up to two decimals.";
    if (!validDate(p.paymentDate) || p.paymentDate > today())
      e[`payments.${i}.paymentDate`] =
        "Enter an actual payment date, no later than today.";
    if (months.find((m) => m.month === p.month)?.start > today())
      e[`payments.${i}.confirmed`] =
        "Future rental periods cannot be receipted.";
  });
  if (!form.confirmation)
    e.confirmation =
      "Confirm that the selected rent payments have actually been made.";
  return e;
}
export function receiptFilename(batch, receipt) {
  const label = (m) => monthLabel(m).replace(/ /g, "_");
  return receipt
    ? `Rent_Receipt_${label(receipt.month)}_${receipt.reference}.pdf`
    : `Rent_Receipts_${label(batch.startDate.slice(0, 7))}_to_${label(batch.endDate.slice(0, 7))}.pdf`;
}
export async function saveReceiptPdf(blob, filename) {
  if (
    blob.type.split(";")[0] !== "application/pdf" ||
    (await blob.slice(0, 5).text()) !== "%PDF-"
  )
    throw new Error("The service did not return a valid PDF. Please retry.");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
