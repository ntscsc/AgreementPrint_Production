CREATE TABLE public.shop_lease_agreement_details (
  "agreementId" TEXT PRIMARY KEY REFERENCES public.agreements(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "agreementLanguage" TEXT,
  "premisesUsage" TEXT NOT NULL DEFAULT 'Commercial',
  "lessorName" TEXT,
  "lessorContact" TEXT,
  "ownerAge" INTEGER,
  "ownerAddress" TEXT,
  "ownerParentName" TEXT,
  "ownerRelationship" TEXT,
  "ownerEmail" TEXT,
  "lesseeName" TEXT,
  "lesseeContact" TEXT,
  "tenantAge" INTEGER,
  "tenantAddress" TEXT,
  "tenantParentName" TEXT,
  "tenantRelationship" TEXT,
  "tenantEmail" TEXT,
  "shopName" TEXT,
  "permittedUse" TEXT,
  "shopAddress" TEXT,
  "doorNumber" TEXT,
  "street" TEXT,
  "locality" TEXT,
  "city" TEXT,
  "district" TEXT,
  "state" TEXT,
  "pincode" TEXT,
  "leaseAmount" DECIMAL(10,2),
  "durationMonths" INTEGER NOT NULL DEFAULT 11,
  "startDate" TIMESTAMP(3),
  "endDate" TIMESTAMP(3),
  "electricityResponsibility" TEXT NOT NULL DEFAULT 'TENANT',
  "noticePeriodMonths" INTEGER NOT NULL DEFAULT 3,
  "witness1Name" TEXT,
  "witness1Address" TEXT,
  "witness2Name" TEXT,
  "witness2Address" TEXT,
  "reviewConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "wordParticulars" JSONB NOT NULL,
  CHECK ("leaseAmount" > 0),
  CHECK ("ownerAge" BETWEEN 1 AND 150 AND "tenantAge" BETWEEN 1 AND 150),
  CHECK ("durationMonths" > 0 AND "noticePeriodMonths" > 0)
);

ALTER TABLE public.shop_lease_agreement_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.shop_lease_agreement_details FROM PUBLIC;
CREATE POLICY agreementprint_backend_guard ON public.shop_lease_agreement_details
  AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'))
  WITH CHECK (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'agreementprint_runtime'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.shop_lease_agreement_details FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON TABLE public.shop_lease_agreement_details TO agreementprint_runtime;
CREATE POLICY agreementprint_runtime_select ON public.shop_lease_agreement_details
  FOR SELECT TO agreementprint_runtime USING (true);
CREATE POLICY agreementprint_runtime_insert ON public.shop_lease_agreement_details
  FOR INSERT TO agreementprint_runtime WITH CHECK (true);
CREATE POLICY agreementprint_runtime_update ON public.shop_lease_agreement_details
  FOR UPDATE TO agreementprint_runtime USING (true) WITH CHECK (true);

INSERT INTO public.agreement_types (id, code, name, "displayOrder", "updatedAt")
VALUES (gen_random_uuid()::text, 'SHOP_LEASE', 'Shop Lease Agreement', 5, CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
