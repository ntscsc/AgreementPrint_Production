ALTER TABLE "customers" ADD COLUMN "username" TEXT, ADD COLUMN "passwordHash" TEXT;
CREATE UNIQUE INDEX "customers_username_key" ON "customers"("username");
ALTER TABLE "customers" ADD CONSTRAINT "customers_username_normalized" CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9_][a-z0-9_.-]{2,29}$');
