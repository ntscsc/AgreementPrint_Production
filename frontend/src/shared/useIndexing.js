import { useEffect } from "react";
import { pages } from "../legal/content.js";
import { business } from "../legal/business.js";

const homeTitle = "AgreementPrint — Rental & Lease Agreements";
const homeDescription = "Prepare rental and lease agreements online with AgreementPrint, operated by Net Time Systems.";

export function useIndexing(path) {
  useEffect(() => {
    const publicPath = path.replace(/\/$/, "");
    const page = Object.hasOwn(pages, publicPath) ? pages[publicPath] : null;
    const home = path === "/";
    document.title = page ? `${page.title} | ${business.platform}` : home ? homeTitle : business.platform;
    document.querySelector('meta[name="description"]').content = page ? page.description : home ? homeDescription : "AgreementPrint account and document services.";
    // All existing informational pages display a draft publication notice.
    document.querySelector('meta[name="robots"]').content = home ? "index, follow" : "noindex, follow";
    let canonical = document.querySelector('link[rel="canonical"]');
    if (home || page) {
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.append(canonical);
      }
      canonical.href = business.website + (home ? "/" : publicPath);
    } else {
      canonical?.remove();
    }
  }, [path]);
}
