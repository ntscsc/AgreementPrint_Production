import { move } from "./auth/Gates.jsx";
import { getAccessToken } from "./customer/api.js";
import React from "react";
import { useRef, useState } from "react";
import Header from "./components/Header.jsx";
import Hero from "./components/Hero.jsx";
import {
  HowItWorks,
  Agreements,
  LanguageSupport,
  FinalCta,
  Services,
} from "./components/Sections.jsx";
import Footer from "./components/Footer.jsx";
export default function App() {
  const [feature, setFeature] = useState("");
  const dialog = useRef(null);
  function notify(name) {
    if (name === "Login" || name === "Account") {
      move(getAccessToken() ? "/customer/dashboard" : "/customer/login");
      return;
    }
    if (name === "Track Order") {
      move("/customer/orders");
      return;
    }
    if (name === "Rental / Lease Agreement") {
      window.location.assign("/customer/dashboard");
      return;
    }
    if (name === "Document Upload") {
      move(getAccessToken() ? "/customer/dashboard" : "/customer/login");
      return;
    }
    setFeature(name);
    dialog.current.showModal();
  }
  return (
    <>
      <Header notify={notify} />
      <main id="home">
        <Hero notify={notify} />
        <HowItWorks />
        <Agreements notify={notify} />
        <LanguageSupport />
        <FinalCta />
        <Services />
      </main>
      <Footer notify={notify} />
      <dialog
        ref={dialog}
        aria-labelledby="notice-title"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <h2 id="notice-title">{feature}</h2>
        <p>
          This feature will be available when the full application launches.
        </p>
        <form method="dialog">
          <button className="button dark" autoFocus>
            Close
          </button>
        </form>
      </dialog>
    </>
  );
}
