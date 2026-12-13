-- Optional external link; preserve every existing order and fulfillment field.
ALTER TABLE "orders" ADD COLUMN "trackingUrl" TEXT;
