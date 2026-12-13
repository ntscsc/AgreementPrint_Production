export const collectionSections = [
  "agreement",
  "owner",
  "tenant",
  "property",
  "terms",
  "additional",
  "review",
];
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
  if (section) return Math.max(0, collectionSections.indexOf(section));
  const oldIndex = Math.max(
    0,
    Math.min(6, (Number(params.get("step")) || 1) - 1),
  );
  return collectionSections.indexOf(legacySections[oldIndex] || "agreement");
}
