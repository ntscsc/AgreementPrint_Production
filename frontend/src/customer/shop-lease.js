import { useApi } from "../shared/Operations.jsx";
import { ensureBackendReady } from "../shared/backend-readiness.js";
import { request } from "./api.js";

async function publicAvailability(path, options) {
  await ensureBackendReady(false, true);
  options.signal.throwIfAborted();
  return request(path, options);
}

export function useShopLeaseAvailability(enabled = true, client = request) {
  const { data, loading, error } = useApi(enabled ? "/agreement-types" : null, client);
  const type = data?.agreementTypes?.find(({ code }) => code === "SHOP_LEASE");
  return { purchasableLanguages: type?.purchasableLanguages ?? [], languages: type?.languages ?? (data ? [] : ["TAMIL", "ENGLISH"]), loading, error };
}

export function usePublicShopLeaseAvailability() {
  return useShopLeaseAvailability(true, publicAvailability);
}
