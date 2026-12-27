export const collectionSections = [
  "agreement",
  "owner",
  "tenant",
  "property",
  "terms",
  "additional",
  "review",
];
export const collectionLabels = [
  "Agreement", "Owner", "Tenant", "Property", "Rental Terms", "Additional Details",
  "Review", "Preview & Stamp",
];
export const reviewStep = collectionSections.indexOf("review");
const legacySections = [
  "agreement",
  "property",
  "owner",
  "tenant",
  "terms",
  "additional",
  "review",
];
export function collectionStep(search) {
  const params = new URLSearchParams(search);
  const section = params.get("section");
  if (section === "custom-rules") return reviewStep;
  if (section) return Math.max(0, collectionSections.indexOf(section));
  const oldIndex = Math.max(
    0,
    Math.min(6, (Number(params.get("step")) || 1) - 1),
  );
  return collectionSections.indexOf(legacySections[oldIndex] || "agreement");
}
