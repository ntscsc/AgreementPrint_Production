import { useEffect, useRef } from "react";

/** Assign a skip-link target after async role gates render the actual page. */
export function usePageFocus(location) {
  const previous = useRef(location);
  useEffect(() => {
    const moved = previous.current !== location;
    previous.current = location;
    const update = () => {
      const main = document.querySelector("main");
      if (!main) return false;
      if (!main.id) main.id = "main-content";
      document.querySelector(".skip-link")?.setAttribute("href", `#${main.id}`);
      main.tabIndex = -1;
      if (moved && !document.querySelector("dialog[open]"))
        main.focus({ preventScroll: true });
      return true;
    };
    if (update()) return;
    const observer = new MutationObserver(() => {
      if (update()) observer.disconnect();
    });
    observer.observe(document.getElementById("root"), { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [location]);
}
