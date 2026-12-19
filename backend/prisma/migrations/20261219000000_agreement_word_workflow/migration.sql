ALTER TABLE public.house_rental_agreement_details ADD COLUMN "wordParticulars" JSONB;
ALTER TABLE public.lease_agreement_details ADD COLUMN "wordParticulars" JSONB;
ALTER TABLE public.shop_rental_agreement_details ADD COLUMN "wordParticulars" JSONB;
ALTER TABLE public.orders ADD COLUMN "agreementWordPlan" JSONB,
  ADD COLUMN "agreementWordFailedAt" TIMESTAMP(3);
ALTER TYPE public."DocumentType" ADD VALUE 'GENERATED_AGREEMENT_WORD';
