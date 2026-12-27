const test = require("node:test"),
  assert = require("node:assert/strict");
let delivery, steps;
test.before(async () => {
  delivery = await import("../src/commerce/delivery.js");
  steps = await import("../src/customer/collection-steps.js");
});
test("old numbered links map semantically to the revised step order", () => {
  const expected = [0, 3, 1, 2, 4, 5, 6];
  for (let old = 1; old <= 7; old++)
    assert.equal(steps.collectionStep("?step=" + old), expected[old - 1]);
  for (let i = 0; i < steps.collectionSections.length; i++)
    assert.equal(
      steps.collectionStep("?section=" + steps.collectionSections[i]),
      i,
    );
  assert.equal(steps.collectionStep("?section=custom-rules"), steps.reviewStep);
  assert.equal(steps.collectionStep(""), 0);
  assert.equal(steps.collectionStep("?section=unknown"), 0);
});
const fields = {
  senderName: "தமிழ் பெயர்",
  senderMobile: "+91 98765 43210",
  senderAddress: "12, தமிழ் தெரு",
  senderCity: "Chennai",
  senderState: "Tamil Nadu",
  senderPincode: "600001",
  recipientName: "Test Recipient",
  recipientMobile: "9876543211",
  deliveryAddress: "25 Recipient Street",
  deliveryCity: "Chennai",
  deliveryState: "Tamil Nadu",
  deliveryPincode: "600017",
  deliveryRegion: "CHENNAI",
  deliveryAddressSource: "OTHER",
};
test("English/Tamil delivery details validate without email or OTP requirements", () => {
  assert.deepEqual(delivery.deliveryErrors(fields, true), {});
});
test("missing sender/recipient fields, review and source are independently rejected", () => {
  for (const key of delivery.deliveryFields)
    assert(
      delivery.deliveryErrors({ ...fields, [key]: "   " }, true)[key],
      key,
    );
  assert.deepEqual(delivery.deliveryErrors(fields, false), {});
});
test("invalid mobiles and PINs are rejected; identifiers stay strings", () => {
  for (const mobile of [
    "1234567890",
    "abc9876543210",
    "98765",
    "9198765432100",
  ])
    assert(!delivery.validDeliveryMobile(mobile));
  for (const mobile of ["9876543210", "+919876543210", "91 98765 43210"])
    assert(delivery.validDeliveryMobile(mobile));
  assert(
    delivery.deliveryErrors({ ...fields, deliveryPincode: "012345" }, true)
      .deliveryPincode,
  );
});
const agreement = {
  houseRentalDetails: {
    landlordName: "Owner",
    landlordContact: "owner@example.com",
    ownerAddress: "Unstructured owner address",
    tenantName: "Tenant",
    tenantContact: "9876543210",
    tenantAddress: "Unstructured tenant address",
    doorNumber: "12",
    street: "Test Street",
    locality: "Locality",
    city: "Chennai",
    district: "Chennai",
    state: "Tamil Nadu",
    pincode: "600001",
  },
};
test("party addresses do not borrow property city/state/PIN or treat email as a mobile", () => {
  const before = JSON.stringify(agreement),
    owner = delivery.recipientFromAgreement(agreement, "OWNER"),
    tenant = delivery.recipientFromAgreement(agreement, "TENANT");
  assert.equal(owner.deliveryAddress, "Unstructured owner address");
  assert.equal(owner.deliveryCity, "");
  assert.equal(owner.recipientMobile, "");
  assert.equal(tenant.recipientMobile, "9876543210");
  assert.equal(JSON.stringify(agreement), before);
});
test("property address uses structured parts without repeating city or guessing recipient", () => {
  const value = delivery.recipientFromAgreement(agreement, "PROPERTY");
  assert.equal(value.deliveryAddress, "12, Test Street, Locality");
  assert.equal(value.deliveryCity, "Chennai");
  assert.equal(value.recipientName, "");
  assert.equal(value.recipientMobile, "");
});
test("lessor/lessee mapping and manual customized address do not inspect uploads", () => {
  const value = delivery.recipientFromAgreement(
    {
      leaseDetails: {
        lessorName: "Lessor",
        lessorContact: "9876543210",
        ownerAddress: "Lessor address",
      },
    },
    "OWNER",
  );
  assert.equal(value.recipientName, "Lessor");
  const empty = delivery.recipientFromAgreement(
    { customizedDetails: { description: "Private upload" } },
    "OTHER",
  );
  assert(Object.values(empty).every((x) => x === ""));
});

test("checkout requires the customer's own contact details independently of delivery", () => {
  assert.deepEqual(delivery.deliveryErrors(fields, undefined, true), {});
  for (const key of delivery.senderFields) {
    assert(
      delivery.deliveryErrors({ ...fields, [key]: "" }, undefined, true)[key],
    );
  }
  assert.notEqual(fields.senderAddress, fields.deliveryAddress);
});

test("delivery region must be explicitly selected and never inferred from a PIN", () => {
  assert(
    delivery.deliveryErrors({ ...fields, deliveryRegion: "" }).deliveryRegion,
  );
  assert(
    delivery.deliveryErrors({ ...fields, deliveryRegion: "WITHIN_CHENNAI" })
      .deliveryRegion,
  );
  assert.deepEqual(
    delivery.deliveryErrors({
      ...fields,
      deliveryRegion: "OTHER_DISTRICT",
      deliveryPincode: "600999",
    }),
    {},
  );
  assert.equal(
    delivery.recipientFromAgreement(agreement, "PROPERTY").deliveryRegion,
    undefined,
  );
});

test("courier particulars stay distinct from the property and optional tenant phone", () => {
  const agreement = { houseRentalDetails: {
    landlordName: "Test Owner", landlordContact: "9876543210",
    tenantName: "Test Tenant", tenantContact: "", city: "Chennai",
    state: "Tamil Nadu", pincode: "600001", doorNumber: "10", street: "Test Street",
    ownerAddress: "Owner Street", tenantAddress: "Tenant Street",
    wordParticulars: {
      ownerCity: "Madurai", ownerState: "Tamil Nadu", ownerPincode: "625001",
      tenantCity: "Salem", tenantState: "Tamil Nadu", tenantPincode: "636001",
      propertyRecipient: "Test Recipient", propertyMobile: "9876543211",
    },
  }};
  const owner = delivery.recipientFromAgreement(agreement, "OWNER");
  assert.equal(owner.deliveryPincode, "625001");
  const tenant = delivery.recipientFromAgreement(agreement, "TENANT");
  assert.equal(tenant.deliveryCity, "Salem");
  assert.ok(delivery.deliveryErrors(tenant).recipientMobile);
  const property = delivery.recipientFromAgreement(agreement, "PROPERTY");
  assert.equal(property.recipientName, "Test Recipient");
  assert.equal(property.deliveryPincode, "600001");
});
