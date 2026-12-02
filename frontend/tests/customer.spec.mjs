import {
  test,
  expect,
  onePagePdf,
  reference,
  phone,
  name,
} from "./fixtures.mjs";
import AxeBuilder from "@axe-core/playwright";

const find = (page) =>
  page.getByRole("combobox", { name: "Search features", exact: true });
const list = (page) =>
  page.getByRole("listbox", { name: "Available features", exact: true });
const paidHeading = (page) =>
  page.getByRole("heading", {
    name: /payment completed successfully|payment confirmed|payment successful|payment received/i,
  });

test("feature search opens in the upper left, filters, exposes state, and supports Escape and Enter", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Service counter" }),
  ).toBeVisible();
  const input = find(page),
    box = list(page);
  const position = await input.boundingBox();
  expect(position).not.toBeNull();
  expect(position.x).toBeLessThan(page.viewportSize().width * 0.45);
  expect(position.y).toBeLessThan(155);
  if (testInfo.project.name === "android") await input.tap();
  else await input.focus();
  await expect(box).toBeVisible();
  await expect(input).toHaveAttribute("aria-expanded", "true");
  await expect(
    box.getByRole("option", { name: "Xerox copies Upload files", exact: true }),
  ).toBeVisible();
  await input.fill("zxqv-not-found");
  await expect(box.getByRole("option")).toHaveCount(0);
  await input.press("Escape");
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-expanded", "false");
  await input.fill("xerox");
  await expect(box).toBeVisible();
  await input.press("ArrowDown");
  await expect(input).toHaveAttribute("aria-activedescendant", /\S+/);
  await input.press("Enter");
  await expect(page).toHaveURL(/\/print\?service=xerox$/);
});

test("all advertised customer features have usable destinations, without page overflow", async ({
  page,
}) => {
  await page.goto("/");
  const input = find(page),
    box = list(page);
  await input.click();
  await expect(
    box.getByRole("option", {
      name: "Counter appointment Enquiry",
      exact: true,
    }),
  ).toBeVisible();
  const all = await box
    .getByRole("option")
    .evaluateAll((options) =>
      options.map((o) => o.getAttribute("aria-label") || o.textContent.trim()),
    );
  // Required always-available actions are asserted independently of the UI implementation.
  const expected = {
    "Document printing Upload files": "/print",
    "Xerox copies Upload files": "/print?service=xerox",
    "Lamination Print finishing": "/print?finish=lamination",
    "Spiral binding Print finishing": "/print?finish=spiral",
    "Track an order Order status": "/track",
    "Send an enquiry Ask the counter": "/enquiry",
    "Service directory Browse": "/services",
    "Print rates Pricing": "/services?section=rates",
    "Official portals External services": "/services?section=portals",
    "Job notices Browse notices": "/services?section=jobs",
    "Scholarships Browse notices": "/services?section=scholarships",
    "Application assistance Enquiry":
      "/enquiry?category=Applications&subject=Online+application",
    "Aadhaar printing Enquiry":
      "/enquiry?category=Documents&subject=Aadhaar+printing",
    "PAN card assistance Enquiry":
      "/enquiry?category=Documents&subject=PAN+card+assistance",
    "Passport assistance Enquiry":
      "/enquiry?category=Applications&subject=Passport+application+assistance",
    "Ration card assistance Enquiry":
      "/enquiry?category=Documents&subject=Telangana+ration+card",
    "Travel booking assistance Enquiry":
      "/enquiry?category=Bookings&subject=Travel+booking+assistance",
    "TTD Darshan assistance Enquiry":
      "/enquiry?category=Bookings&subject=TTD+Darshan+ticket+assistance",
    "Counter appointment Enquiry":
      "/enquiry?category=Bookings&subject=Counter+appointment",
  };
  expect(new Set(all).size).toBe(all.length);
  for (const label of Object.keys(expected)) expect(all).toContain(label);
  expect(all.join(" ")).toMatch(/scholarship/i);
  expect(all.join(" ")).toMatch(/application/i);
  expect(all.join(" ")).toMatch(/booking/i);
  for (const label of all) {
    await test.step(label, async () => {
      await page.goto("/");
      await input.click();
      await box.getByRole("option", { name: label, exact: true }).click();
      await expect(page).not.toHaveURL(/\/$/);
      const url = new URL(page.url());
      expect(url.origin).toBe("http://127.0.0.1:4397");
      if (expected[label])
        expect(url.pathname + url.search).toBe(expected[label]);
      await expect(page.getByRole("main").first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, "customer layout fits viewport").toBeLessThanOrEqual(1);
    });
  }
});

test("home and expanded search meet the automated WCAG A/AA checks", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Service counter" }),
  ).toBeVisible();
  for (const state of ["closed", "open"]) {
    if (state === "open") await find(page).click();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
      state,
    ).toEqual([]);
  }
});

async function beginXerox(page, action = "Complete simulated checkout") {
  await page.goto("/print?service=xerox");
  const pay = page.getByRole("button", {
    name: "Continue to payment",
    exact: true,
  });
  await expect(pay).toBeDisabled();
  const file = onePagePdf();
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(
    page.getByText(file.name, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Service", exact: true }),
  ).toHaveValue("xerox");
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await pay.click();
  await page.getByRole("button", { name: action }).click();
}

test("one-page Xerox checkout confirms a captured payment and tracks the same order", async ({
  page,
  fixtures,
}) => {
  await beginXerox(page);
  await expect(paidHeading(page)).toBeVisible();
  await expect(
    page.getByText(reference, { exact: true }).first(),
  ).toBeVisible();
  const calls = fixtures.requests.filter((r) => r.key.startsWith("POST"));
  expect(calls.map((r) => r.key)).toEqual([
    "POST /orders/create",
    "POST /payments/create",
    "POST /payments/verify",
  ]);
  expect(calls[0].form).toMatchObject({
    name,
    phone,
    filename: "fixture-one-page.pdf",
    options: [{ service_type: "xerox", copies: 1, color_mode: "bw" }],
  });
  expect(calls[0].form.bytes).toBe(onePagePdf().buffer.length);
  await page.getByRole("link", { name: "Track this order" }).click();
  await expect(page.getByLabel("Order number", { exact: true })).toHaveValue(
    reference,
  );
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await page.getByRole("button", { name: /track order|find order/i }).click();
  await expect(
    page.getByRole("status").getByText(reference, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").getByText("Paid", { exact: true }),
  ).toBeVisible();
});

test("authorized but uncaptured payments never display a paid confirmation", async ({
  page,
  fixtures,
}) => {
  fixtures.checkout = "pending";
  await beginXerox(page);
  await expect(page.getByText(/do not pay again/i)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Order saved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reopen payment" }),
  ).toHaveCount(0);
  await expect(paidHeading(page)).toHaveCount(0);
  expect(fixtures.paid).toBe(false);
  expect(fixtures.requests.some((c) => c.key === "POST /payments/verify")).toBe(
    true,
  );
});

test("tracking a missing test order gives an error, not another customer record", async ({
  page,
  fixtures,
}) => {
  await page.goto("/track");
  await page
    .getByLabel("Order number", { exact: true })
    .fill("AA-20261202-000000");
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await page.getByRole("button", { name: /track order|find order/i }).click();
  await expect(page.getByText(/order not found/i).first()).toBeVisible();
  await expect(
    page.getByRole("status").getByText(reference, { exact: true }),
  ).toHaveCount(0);
  expect(
    fixtures.requests.filter((c) => c.key.endsWith("/orders/track")),
  ).toHaveLength(1);
});

test("a service enquiry can be sent and the customer receives its reference", async ({
  page,
  fixtures,
}) => {
  await page.goto("/enquiry");
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("Printing & Xerox");
  await page.getByLabel("Subject", { exact: true }).fill("Xerox pickup");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Please explain the collection options for a Xerox request.");
  await page
    .getByRole("button", { name: /send enquiry|submit enquiry/i })
    .click();
  await expect(page.getByText("ENQ-FIXTURE", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Track your enquiry/i }).click();
  await expect(page.getByLabel("Order number", { exact: true })).toHaveValue(
    "ENQ-FIXTURE",
  );
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await page.getByRole("button", { name: "Track order", exact: true }).click();
  await expect(
    page.getByRole("status").getByText("No reply yet.", { exact: true }),
  ).toBeVisible();
  expect(
    JSON.parse(fixtures.requests.find((r) => r.key === "POST /enquiries").body),
  ).toMatchObject({
    customer_name: name,
    phone,
    category: "Printing & Xerox",
    subject: "Xerox pickup",
  });
});

test("unauthenticated staff routes require sign-in and reject an invalid fixture login", async ({
  page,
  fixtures,
}) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(fixtures.requests.filter((c) => /\/admin/.test(c.key))).toHaveLength(
    0,
  );
  await page
    .getByLabel("Admin email", { exact: true })
    .fill("qa@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("local-test-only");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(
    page.getByText("Invalid credentials.", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(
    fixtures.requests.filter((c) => /\/admin/.test(c.key)).map((c) => c.key),
  ).toEqual(["POST /admin/login"]);
});

test("dismissal preserves the original order and retry does not create a second one", async ({
  page,
  fixtures,
}) => {
  await beginXerox(page, "Dismiss simulated checkout");
  await expect(
    page.getByRole("heading", { name: "Order saved" }),
  ).toBeVisible();
  await expect(page.getByText(reference, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reopen payment" }).click();
  await page
    .getByRole("button", { name: "Complete simulated checkout" })
    .click();
  await expect(paidHeading(page)).toBeVisible();
  expect(
    fixtures.requests.filter((r) => r.key === "POST /orders/create"),
  ).toHaveLength(1);
  expect(
    fixtures.requests.filter((r) => r.key === "POST /payments/create"),
  ).toHaveLength(2);
});

test("finishing links preselect their requested option; file removal disables checkout", async ({
  page,
}) => {
  for (const [value, label] of [
    ["lamination", /lamination/i],
    ["spiral", /spiral binding/i],
  ]) {
    await page.goto("/print?finish=" + value);
    await expect(page.getByRole("checkbox", { name: label })).toBeChecked();
    await page.getByLabel("Choose documents").setInputFiles(onePagePdf());
    await expect(
      page.getByRole("button", { name: "Continue to payment" }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "Remove fixture-one-page.pdf" })
      .click();
    await expect(
      page.getByRole("button", { name: "Continue to payment" }),
    ).toBeDisabled();
  }
});

test("unavailable catalogue and feed have usable retry paths; the directory never fabricates notices", async ({
  page,
  fixtures,
}) => {
  fixtures.catalogueUnavailable = true;
  await page.goto("/services");
  await expect(
    page.getByText("Additional counter listings could not be loaded.", {
      exact: false,
    }),
  ).toBeVisible();
  fixtures.catalogueUnavailable = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("link", { name: /Counter appointment/ }),
  ).toBeVisible();
  fixtures.noticeUnavailable = true;
  await page
    .getByRole("navigation", { name: "Directory sections" })
    .getByRole("link", { name: "Job notices" })
    .click();
  await expect(
    page.getByText("The notice feed could not be loaded.", { exact: false }),
  ).toBeVisible();
  fixtures.noticeUnavailable = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("heading", { name: "Synthetic application notice" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Directory sections" })
    .getByRole("link", { name: "Scholarships" })
    .click();
  await expect(
    page.getByText(/No notices are listed here right now/),
  ).toBeVisible();
});

async function openApplication(page) {
  await page.goto("/services?section=jobs");
  await expect(
    page.getByRole("heading", { name: "Synthetic application notice" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Check application options" }).click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Synthetic application notice",
    }),
  ).toBeVisible();
}

test("applications use a server-quoted non-default fee through to receipt", async ({
  page,
  fixtures,
}) => {
  await openApplication(page);
  await expect(page.getByText("₹125", { exact: true })).toBeVisible();
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await page.getByLabel("Choose documents").setInputFiles(onePagePdf());
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page
    .getByRole("button", { name: "Complete simulated checkout" })
    .click();
  await expect(paidHeading(page)).toBeVisible();
  await expect(page.getByText("₹125", { exact: true })).toBeVisible();
  expect(
    fixtures.requests.filter((r) => r.key.startsWith("POST")).map((r) => r.key),
  ).toEqual([
    "POST /applications/create",
    "POST /payments/create",
    "POST /payments/verify",
  ]);
});

test("unpriced applications offer an enquiry without accepting documents or opening checkout", async ({
  page,
  fixtures,
}) => {
  fixtures.tariffAvailable = false;
  await openApplication(page);
  await expect(
    page.getByRole("heading", { name: "Online payment unavailable" }),
  ).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Continue to payment" }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: "Enquire about this application" })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue("Applications");
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
    "Synthetic application notice",
  );
  expect(
    fixtures.requests.filter((r) => r.key.startsWith("POST")),
  ).toHaveLength(0);
});

test("the staff dashboard verifies the session before reading data and signs out expired sessions", async ({
  page,
  fixtures,
}) => {
  fixtures.approveStaffLogin = true;
  await page.goto("/admin/login");
  await page
    .getByLabel("Admin email", { exact: true })
    .fill("qa@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("local-test-only");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(
    page.getByRole("button", { name: /^orders\s+0$/i }),
  ).toBeVisible();
  const events = fixtures.requests.map((r) => r.key);
  for (const key of ["GET /orders/admin/all", "GET /enquiries/admin/all"]) {
    expect(events).toContain(key);
    expect(events.indexOf(key)).toBeGreaterThan(
      events.indexOf("GET /admin/verify"),
    );
  }
  const before = events.length;
  fixtures.approveStaffLogin = false;
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(fixtures.requests.slice(before).map((r) => r.key)).toEqual([
    "GET /admin/verify",
  ]);
});

test("customer forms and staff sign-in meet automated WCAG A/AA checks", async ({
  page,
}) => {
  for (const route of ["/print", "/track", "/enquiry", "/admin/login"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
      route,
    ).toEqual([]);
  }
});

test("the home rate card takes customers to Xerox ordering and full rates", async ({ page }) => {
  await page.goto("/");
  const rates = page.getByRole("complementary", { name: "Counter rates" });
  await expect(rates.getByText(/₹2/)).toBeVisible();
  await expect(rates.getByText(/₹5/)).toBeVisible();
  await rates.getByRole("link", { name: "Start a Xerox order" }).click();
  await expect(page).toHaveURL(/\/print\?service=xerox$/);
  await page.goBack();
  await rates.getByRole("link", { name: "All printing rates" }).click();
  await expect(page).toHaveURL(/\/services\?section=rates$/);
});
