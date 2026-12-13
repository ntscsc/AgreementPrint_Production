-- Additive only. Historical rows deliberately retain NULL pricing/contact metadata.
ALTER TABLE "customized_agreement_details"
 ADD COLUMN "contactMobile" TEXT,
 ADD COLUMN "contactEmail" TEXT,
 ADD COLUMN "reviewStatus" TEXT,
 ADD COLUMN "quotationVersion" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "quotationAmount" DECIMAL(10,2),
 ADD COLUMN "quotationNotes" TEXT,
 ADD COLUMN "quotationPublishedAt" TIMESTAMP(3),
 ADD COLUMN "quotationAdminId" TEXT;
ALTER TABLE "orders"
 ADD COLUMN "courierCharge" DECIMAL(10,2),
 ADD COLUMN "deliveryRegion" TEXT,
 ADD COLUMN "pricingVersion" INTEGER,
 ADD COLUMN "quotationVersion" INTEGER,
 ADD COLUMN "pricingSnapshot" JSONB;
CREATE TABLE "pricing_revisions" (
 "version" SERIAL PRIMARY KEY,
 "configuration" JSONB NOT NULL,
 "adminId" TEXT,
 "adminName" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- No invented delivery boundaries: eligible PINs require explicit client approval.
INSERT INTO "pricing_revisions" ("configuration")
SELECT '{"standard":{"HOUSE_RENTAL":{"100":30000,"200":40000},"LEASE":{"100":30000,"200":40000},"SHOP_RENTAL":{"100":30000,"200":40000}},"withinCourierPaise":5000,"outsideCourierPaise":10000,"withinPincodes":[],"outsidePincodes":[],"regionSource":""}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM "pricing_revisions");
