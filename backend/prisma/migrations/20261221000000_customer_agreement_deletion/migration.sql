-- Only agreement deletion is added. Owned particulars already cascade from their agreement.
GRANT DELETE ON TABLE public.agreements TO agreementprint_runtime;
CREATE POLICY agreementprint_runtime_delete ON public.agreements
  FOR DELETE TO agreementprint_runtime
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
