ALTER TABLE "house_rental_agreement_details"
ADD COLUMN "executionPlace" TEXT,
ADD COLUMN "executionDate" TIMESTAMP(3),
ADD COLUMN "ownerRelationship" TEXT,
ADD COLUMN "ownerAge" INTEGER,
ADD COLUMN "tenantRelationship" TEXT,
ADD COLUMN "tenantAge" INTEGER,
ADD COLUMN "shopName" TEXT;
ALTER TABLE "lease_agreement_details"
ADD COLUMN "executionPlace" TEXT,
ADD COLUMN "executionDate" TIMESTAMP(3),
ADD COLUMN "ownerRelationship" TEXT,
ADD COLUMN "ownerAge" INTEGER,
ADD COLUMN "tenantRelationship" TEXT,
ADD COLUMN "tenantAge" INTEGER,
ADD COLUMN "shopName" TEXT;
ALTER TABLE "shop_rental_agreement_details"
ADD COLUMN "executionPlace" TEXT,
ADD COLUMN "executionDate" TIMESTAMP(3),
ADD COLUMN "ownerRelationship" TEXT,
ADD COLUMN "ownerAge" INTEGER,
ADD COLUMN "tenantRelationship" TEXT,
ADD COLUMN "tenantAge" INTEGER,
ADD COLUMN "shopName" TEXT;