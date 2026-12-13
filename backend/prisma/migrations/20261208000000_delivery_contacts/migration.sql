-- Nullable snapshot fields preserve existing orders and delivery addresses.
ALTER TABLE "orders"
  ADD COLUMN "senderName" TEXT,
  ADD COLUMN "senderMobile" TEXT,
  ADD COLUMN "senderAddress" TEXT,
  ADD COLUMN "senderCity" TEXT,
  ADD COLUMN "senderState" TEXT,
  ADD COLUMN "senderPincode" TEXT,
  ADD COLUMN "recipientName" TEXT,
  ADD COLUMN "recipientMobile" TEXT,
  ADD COLUMN "deliveryAddressSource" TEXT,
  ADD COLUMN "deliveryConfirmedAt" TIMESTAMP(3);
