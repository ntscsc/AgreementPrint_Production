import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { move } from "../auth/Gates.jsx";
import { useShopLeaseAvailability } from "./shop-lease.js";
import sizes from "./icon-sizes.js";
import "./agreement-selector.css";

const existingAgreements = [
  {
    code: "HOUSE_RENTAL",
    name: "Rental Agreement",
    summary: "Residential rental preparation.",
    description:
      "Prepare a residential rental agreement by providing the required owner, tenant, property and rental details.",
    action: "Create Rental Agreement",
    path: "/customer/agreements/house-rental",
    icon: "9c813",
  },
  {
    code: "LEASE",
    name: "Lease Agreement",
    summary: "Prepare a lease from your details.",
    description:
      "Prepare a lease agreement by providing the required lessor, lessee, property and lease details.",
    action: "Create Lease Agreement",
    path: "/customer/agreements/lease",
    icon: "05be3",
  },
  {
    code: "SHOP_RENTAL",
    name: "Shop Rental Agreement",
    summary: "Commercial rental preparation.",
    description:
      "Prepare a shop rental agreement by providing the required owner, tenant, commercial property and rental details.",
    action: "Create Shop Rental Agreement",
    path: "/customer/agreements/shop-rental",
    icon: "bf535",
  },
  {
    code: "CUSTOMIZED_LEGAL",
    name: "Customized Legal Agreement",
    summary: "Upload your legal document.",
    description:
      "Upload your existing legal document and provide the necessary instructions for customized agreement preparation.",
    action: "Create Custom Agreement",
    path: "/customer/agreements/customized-legal",
    icon: "f0d38",
  },
];

function AgreementIcon({ name }) {
  return <img src={`/assets/customer/${name}.png`} alt="" {...sizes[name]} />;
}

export default function AgreementSelector() {
  const { languages, purchasableLanguages, loading } = useShopLeaseAvailability();
  const agreements = languages.length ? [...existingAgreements.slice(0, 3), {
    code: "SHOP_LEASE",
    name: "Shop Lease Agreement",
    summary: "Commercial lease preparation.",
    description: "Prepare a shop lease with a lease advance, specified term and commercial purpose.",
    action: !loading && !purchasableLanguages.length ? "Start Shop Lease Draft" : "Create Shop Lease Agreement",
    path: "/customer/agreements/shop-lease",
    icon: "bf535",
  }, existingAgreements[3]] : existingAgreements;
  const id = useId();
  const container = useRef(null);
  const trigger = useRef(null);
  const optionRefs = useRef([]);
  const navigating = useRef(false);
  const search = useRef({ text: "", time: 0 });
  const [selected, setSelected] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [menuSpace, setMenuSpace] = useState({ above: false, height: 360 });
  const choice = agreements.find((agreement) => agreement.code === selected);

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const bounds = trigger.current.getBoundingClientRect();
      const below = window.innerHeight - bounds.bottom - 16;
      const above = bounds.top - 16;
      const opensAbove = below < 180 && above > below;
      setMenuSpace({
        above: opensAbove,
        height: Math.min(360, Math.max(0, opensAbove ? above : below)),
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, { passive: true });
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (open) optionRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(index) {
    if (!agreements[index]) return;
    setSelected(agreements[index].code);
    setActive(index);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function keyboard(event) {
    const last = agreements.length - 1;
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      if (open) event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else {
        setActive(
          Math.max(
            0,
            agreements.findIndex((item) => item.code === selected),
          ),
        );
        setOpen(true);
      }
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
      if (event.key === "Home") setActive(0);
      else if (event.key === "End") setActive(last);
      else if (!open) {
        const current = agreements.findIndex((item) => item.code === selected);
        setActive(current < 0 ? (event.key === "ArrowUp" ? last : 0) : current);
      } else
        setActive(
          (index) =>
            (index + (event.key === "ArrowDown" ? 1 : last)) %
            agreements.length,
        );
      return;
    }
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const now = Date.now();
      search.current = {
        text:
          now - search.current.time < 700
            ? search.current.text + event.key.toLowerCase()
            : event.key.toLowerCase(),
        time: now,
      };
      const index = agreements.findIndex((item) =>
        item.name.toLowerCase().startsWith(search.current.text),
      );
      if (index >= 0) {
        setActive(index);
        setOpen(true);
      }
    }
  }

  return (
    <div className="agreement-selection-panel" ref={container}>
      <div className="agreement-selection-controls">
        <div className="agreement-selection-field">
          <span id={`${id}-label`} className="agreement-selection-label">
            Agreement Type
          </span>
          <div className="agreement-selection-dropdown">
            <button
              ref={trigger}
              type="button"
              role="combobox"
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-description`}
              aria-haspopup="listbox"
              aria-expanded={open}
              aria-controls={open ? `${id}-options` : undefined}
              aria-activedescendant={
                open ? `${id}-option-${active}` : undefined
              }
              className={`agreement-selection-trigger ${choice ? "has-selection" : ""}`}
              onKeyDown={keyboard}
              onBlur={(event) => {
                if (!container.current?.contains(event.relatedTarget))
                  setOpen(false);
              }}
              onClick={() => {
                if (!open)
                  setActive(
                    Math.max(
                      0,
                      agreements.findIndex((item) => item.code === selected),
                    ),
                  );
                setOpen((value) => !value);
              }}
            >
              {choice && <AgreementIcon name={choice.icon} />}
              <span>{choice?.name || "Select an agreement type"}</span>
              <span
                className="agreement-selection-chevron"
                aria-hidden="true"
              />
            </button>
            {open && (
              <div
                id={`${id}-options`}
                role="listbox"
                aria-labelledby={`${id}-label`}
                className="agreement-selection-menu"
                style={{
                  maxHeight: menuSpace.height,
                  top: menuSpace.above ? "auto" : undefined,
                  bottom: menuSpace.above ? "calc(100% + 8px)" : undefined,
                }}
              >
                {agreements.map((agreement, index) => (
                  <div
                    key={agreement.code}
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={selected === agreement.code}
                    className={`agreement-selection-option ${active === index ? "is-active" : ""}`}
                    ref={(element) => {
                      optionRefs.current[index] = element;
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(index)}
                  >
                    <span className="agreement-selection-option-icon">
                      <AgreementIcon name={agreement.icon} />
                    </span>
                    <span className="agreement-selection-option-copy">
                      <strong>{agreement.name}</strong>
                      <small>{agreement.summary}</small>
                    </span>
                    <span
                      className="agreement-selection-indicator"
                      aria-hidden="true"
                    >
                      {selected === agreement.code ? "?" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          className="customer-button agreement-selection-create"
          disabled={!choice}
          onClick={() => {
            if (!choice || navigating.current) return;
            navigating.current = true;
            move(choice.path);
          }}
        >
          {choice?.action || "Create Agreement"}
          <AgreementIcon name="b0702" />
        </button>
      </div>
      <p
        id={`${id}-description`}
        className="agreement-selection-description"
        aria-live="polite"
        aria-atomic="true"
      >
        {choice?.description ||
          "Select an agreement type to see the details and get started."}
      </p>
    </div>
  );
}
