import { useApi } from "../shared/Operations.jsx";

export function useShopLeaseAvailability(enabled = true) {
  const { data, loading, error } = useApi(enabled ? "/agreement-types" : null);
  const type = data?.agreementTypes?.find(({ code }) => code === "SHOP_LEASE");
  return { languages: type?.languages ?? ["TAMIL", "ENGLISH"], loading, error };
}
