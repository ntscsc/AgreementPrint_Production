// Run against a local Vite server: node tests/legal-pages.browser.cjs
const assert = require("node:assert/strict");
const { chromium } = require("../../backend/node_modules/playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const origin = process.env.LEGAL_TEST_ORIGIN || "http://localhost:3011";
const routes = [
  "privacy-policy",
  "terms-and-conditions",
  "refund-policy",
  "delivery-policy",
  "contact-us",
  "about-us",
];
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE }
      : {}),
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  // This test never contacts a real API, payment gateway or OAuth service.
  await page.route("**/api/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: {} }),
    }),
  );
  let checks = 0;
  try {
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        const response = await page.goto(`${origin}/${route}`);
        assert.equal(response.status(), 200);
        await page.locator(".legal-page h1").waitFor();
        assert.match(await page.title(), /AgreementPrint/);
        assert.ok(
          await page
            .locator('meta[name="description"]')
            .getAttribute("content"),
        );
        assert.equal(
          await page.locator('link[rel="canonical"]').getAttribute("href"),
          `https://agreementprint.in/${route}`,
        );
        assert.equal(await page.locator("h1").count(), 1);
        const headerBox = await page.locator(".header").boundingBox();
        const headingBox = await page.locator("h1").boundingBox();
        assert.ok(
          headingBox.y >= headerBox.y + headerBox.height,
          `${route} heading obscured at ${width}`,
        );
        assert.equal(await page.locator(".legal-draft").count(), 1);
        assert.equal(
          await page
            .locator('footer nav[aria-label="Legal and policies"] a')
            .count(),
          4,
        );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${route} overflows at ${width}`,
        );
        for (const href of await page
          .locator('main a[href^="#"]')
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("href")),
          )) {
          assert.equal(
            await page.locator(href).count(),
            1,
            `missing anchor ${href}`,
          );
        }
        await page.reload();
        await page.locator(".legal-page h1").waitFor();
        checks++;
      }
    }
    await page.locator('footer a[href="/privacy-policy"]').click();
    await page.waitForURL("**/privacy-policy");
    assert.equal(await page.locator("h1").innerText(), "Privacy Policy");
    await page.locator('footer a[href="/contact-us"]').click();
    await page.waitForURL("**/contact-us");
    assert.equal(
      await page.locator('main a[href="mailto:ntscsc@gmail.com"]').count(),
      1,
    );
    await page.goto(`${origin}/privacy-policy`);
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement.className),
      "skip-link",
    );
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(() => document.activeElement.tagName),
      "MAIN",
    );
    for (const route of ["customer/signup", "customer/login"]) {
      await page.goto(`${origin}/${route}`);
      await page.locator(".auth-main").waitFor();
      assert.equal(
        await page
          .locator('.policy-references a[href="/privacy-policy"]')
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator('.policy-references a[href="/terms-and-conditions"]')
          .count(),
        1,
      );
    }
    await page.goto(`${origin}/admin/login`);
    assert.equal(await page.locator(".policy-references").count(), 0);
    const customer = {
      id: "policy-customer",
      fullName: "Local browser fixture",
      mobile: "9000000000",
    };
    const agreement = {
      id: "policy-agreement",
      referenceNumber: "LOCAL-POLICY",
      status: "SUBMITTED",
      language: "ENGLISH",
      agreementType: { code: "HOUSE_RENTAL", name: "House Rental" },
      referral: null,
      order: null,
    };
    const pricing = {
      totalAmount: "350.00",
      originalAmount: "350.00",
      agentCodeDiscount: "0.00",
      serviceFee: "200.00",
      stampPaperCost: "100.00",
      courierCharge: "50.00",
      reviewToken: "local-policy",
      stampPaper: { stampValue: 100 },
    };
    await page.route("**/api/**", (route) => {
      const url = new URL(route.request().url());
      let data = {};
      if (url.pathname.endsWith("/me") || url.pathname.endsWith("/profile"))
        data = { customer };
      else if (url.pathname.endsWith("/pricing")) data = { pricing };
      else if (url.pathname.includes("/agreements/")) data = { agreement };
      else if (url.pathname.includes("/orders/"))
        data = {
          order: {
            id: "policy-order",
            orderNumber: "LOCAL-POLICY",
            status: "PENDING_PAYMENT",
            totalAmount: "350.00",
            baseAmount: "200.00",
            stampPaperCost: "100.00",
            courierCharge: "50.00",
            agreement,
            payments: [],
          },
        };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data }),
      });
    });
    await page.evaluate(() =>
      sessionStorage.setItem(
        "nettimesystems.customer.accessToken",
        "local-browser-fixture",
      ),
    );
    await page.goto(`${origin}/customer/agreements/policy-agreement/payment`);
    await page.locator(".ops-consent").waitFor();
    assert.equal(await page.locator(".policy-references a").count(), 5);
    assert.equal(
      await page.locator('.ops-consent input[type="checkbox"]').isChecked(),
      false,
    );
    await page.goto(`${origin}/customer/orders/policy-order/payment`);
    await page.locator(".result-page .policy-references").waitFor();
    assert.equal(await page.locator(".policy-references a").count(), 5);
    await page.goto(`${origin}/`);
    for (const route of routes)
      assert.equal(await page.locator(`footer a[href="/${route}"]`).count(), 1);
    assert.deepEqual(errors, []);
    const out = path.resolve(__dirname, "../../.verify/legal-pages");
    fs.mkdirSync(out, { recursive: true });
    await page.goto(`${origin}/privacy-policy`);
    await page.setViewportSize({ width: 375, height: 900 });
    await page.screenshot({
      path: path.join(out, "privacy-mobile.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(out, "privacy-desktop.png"),
      fullPage: true,
    });
    console.log(
      `${checks} route/viewport checks passed, including reloads, metadata, anchors, overflow, footer, keyboard, auth references and console checks.`,
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
