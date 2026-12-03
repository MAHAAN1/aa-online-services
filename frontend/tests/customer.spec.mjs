import {
  test,
  expect,
  onePagePdf,
  reference,
  phone,
  name,
} from "./fixtures.mjs";
import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";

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

test("the home rate card takes customers to Xerox ordering and full rates", async ({
  page,
}) => {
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

test("directory filtering announces the result and clears back to the full searchable list", async ({
  page,
}) => {
  await page.goto("/services");
  const main = page.getByRole("main");
  const input = main.getByRole("textbox", { name: "Filter directory" });
  const count = main.getByRole("status");
  const appointment = main.getByRole("link", { name: /Counter appointment/ });
  await expect(appointment).toBeVisible();
  await expect(count).toHaveText(/^\d+ services$/);
  await input.fill("counter appointment");
  await expect(count).toHaveText("1 service");
  await expect(appointment).toBeVisible();
  await expect(
    main.getByRole("link", { name: /^Document printing/ }),
  ).toHaveCount(0);
  await input.fill("not-a-service");
  await expect(count).toHaveText("No services match that search.");
  await expect(appointment).toHaveCount(0);
  await main.getByRole("button", { name: "Clear directory filter" }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(count).toHaveText(/^\d+ services$/);
  await appointment.click();
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
    "Counter appointment",
  );
});

test("file feedback rejects unsupported selections and recalculates the checked image estimate without guessing PDF pages", async ({
  page,
  fixtures,
}) => {
  await page.goto("/print");
  const choose = page.getByLabel("Choose documents", { exact: true });
  const estimate = page.getByRole("status", {
    name: "Live estimate",
    exact: true,
  });
  const pay = page.getByRole("button", { name: "Continue to payment" });
  await expect(estimate).toHaveText(/Add a document for an estimate/);
  await choose.setInputFiles({
    name: "fixture-note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("A synthetic note in an unsupported format."),
  });
  await expect(page.getByRole("alert")).toHaveText(/Choose a PDF, PNG or JPEG/);
  await expect(pay).toBeDisabled();
  const image = {
    name: "fixture-pixel.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF7kAAAAASUVORK5CYII=",
      "base64",
    ),
  };
  await choose.setInputFiles(image);
  await expect(choose).toHaveAccessibleDescription(
    /1 of 20 documents selected/,
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(estimate).toContainText("Estimated total");
  await expect(estimate.getByText("₹2", { exact: true })).toBeVisible();
  const copies = page.getByRole("spinbutton", { name: "Copies", exact: true });
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await copies.fill("0");
  await expect(estimate).toContainText("Check the copy count");
  await pay.click();
  await expect(copies).toBeFocused();
  expect(fixtures.requests.filter((r) => r.key.startsWith("POST"))).toEqual([]);
  await copies.fill("2");
  await page
    .getByRole("combobox", { name: "Service", exact: true })
    .selectOption("xerox");
  await page
    .getByRole("combobox", { name: "Colour", exact: true })
    .selectOption("color");
  await page.getByRole("checkbox", { name: /lamination/i }).check();
  await page.getByRole("checkbox", { name: /spiral binding/i }).check();
  await expect(estimate.getByText("₹100", { exact: true })).toBeVisible();
  await choose.setInputFiles(onePagePdf());
  await expect(choose).toHaveAccessibleDescription(
    /2 of 20 documents selected/,
  );
  await expect(estimate).toContainText("Known charges (excludes PDFs)");
  await expect(estimate).toContainText(
    "PDF pages will be checked by the server.",
  );
  await expect(estimate.getByText("₹100", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Remove " + image.name, exact: true })
    .click();
  await expect(choose).toBeFocused();
  // With only a PDF and the fixed binding fee, ₹40 is known but not a total.
  await expect(estimate.getByText("₹40", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /spiral binding/i }).uncheck();
  await expect(estimate).toContainText("Total after PDF page count");
  await expect(estimate.getByText(/₹/)).toHaveCount(0);
  expect(fixtures.requests.filter((r) => r.key.startsWith("POST"))).toEqual([]);
});

async function paste(phoneInput, value) {
  await phoneInput.evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, value);
}

function expectTrackingRequests(fixtures, count) {
  const tracking = fixtures.requests.filter((c) =>
    c.key.endsWith(" /orders/track"),
  );
  expect(tracking).toHaveLength(count);
  for (const call of tracking) {
    const query = call.key.startsWith("POST")
      ? JSON.parse(call.body)
      : Object.fromEntries(call.url.searchParams);
    expect(query).toMatchObject({ order_number: reference, phone });
  }
}

test("tracking validates the phone, refreshes the same request, preserves the last result on failure, and clears it on editing", async ({
  page,
  fixtures,
}) => {
  fixtures.orderCreated = true;
  await page.goto("/track?order=" + reference);
  const phoneInput = page.getByLabel("Phone number", { exact: true });
  const submit = page.getByRole("button", { name: "Track order", exact: true });
  await phoneInput.fill("01234");
  await page.getByLabel("Order number", { exact: true }).focus();
  await expect(phoneInput).toHaveAttribute("aria-invalid", "true");
  await expect(phoneInput).toHaveAccessibleDescription(
    /Enter a 10-digit phone number/,
  );
  await submit.click();
  expectTrackingRequests(fixtures, 0);

  await phoneInput.focus();
  await paste(phoneInput, "+91 00000 00000");
  await expect(phoneInput).toHaveValue(phone);
  await expect(phoneInput).not.toHaveAttribute("aria-invalid", "true");
  await submit.click();
  const received = page.getByRole("heading", { name: "Received", exact: true });
  await expect(received).toBeFocused();
  await expect(
    page.getByRole("status").getByText(reference, { exact: true }),
  ).toBeVisible();

  const refresh = page.getByRole("button", { name: "Refresh status" });
  fixtures.trackingAvailable = false;
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText(
    "Showing the previous result.",
  );
  await expect(received).toBeVisible();
  fixtures.trackingAvailable = true;
  fixtures.orderStatus = "ready";
  await refresh.click();
  await expect(
    page.getByRole("heading", { name: "Ready", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Your order is ready for collection."),
  ).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Order progress" })
      .getByText("Ready", { exact: true }),
  ).toHaveAttribute("aria-current", "step");
  expectTrackingRequests(fixtures, 3);

  await phoneInput.focus();
  await paste(phoneInput, "+91 11111 11111");
  await expect(phoneInput).toHaveValue("1111111111");
  await expect(refresh).toHaveCount(0);
  await expect(
    page.getByRole("status").getByText(reference, { exact: true }),
  ).toHaveCount(0);
  expectTrackingRequests(fixtures, 3);
});

test("the saved receipt can check capture and copy its reference without opening another checkout", async ({
  page,
  fixtures,
}) => {
  await page.addInitScript(() => {
    // Deterministic synthetic clipboard: both the permission and refusal paths
    // execute through the real button without reading a device clipboard.
    window.qaClipboard = { last: "", deny: false };
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          if (window.qaClipboard.deny)
            throw new Error("Fixture clipboard denied");
          window.qaClipboard.last = text;
        },
      },
    });
  });
  fixtures.checkout = "pending";
  await beginXerox(page);
  const refresh = page.getByRole("button", { name: "Refresh payment status" });
  const copy = page.getByRole("button", { name: "Copy reference" });
  await expect(
    page.getByRole("heading", { name: "Order saved" }),
  ).toBeVisible();
  await copy.click();
  await expect(
    page.getByRole("status").getByText("Reference copied."),
  ).toBeVisible();
  expect(await page.evaluate(() => window.qaClipboard.last)).toBe(reference);
  await page.evaluate(() => {
    window.qaClipboard.deny = true;
  });
  await copy.click();
  await expect(
    page.getByRole("status").getByText(/Couldn’t copy automatically/),
  ).toBeVisible();
  expect(await page.evaluate(() => getSelection().toString())).toBe(reference);

  await refresh.click();
  await expect(
    page.getByRole("status").getByText(/hasn’t confirmed a payment/),
  ).toBeVisible();
  await expect(paidHeading(page)).toHaveCount(0);
  fixtures.trackingAvailable = false;
  await refresh.click();
  await expect(
    page.getByRole("status").getByText(/status could not be refreshed/),
  ).toBeVisible();
  await expect(page.getByText(reference, { exact: true })).toBeVisible();
  fixtures.trackingAvailable = true;
  fixtures.paid = true;
  await refresh.click();
  await expect(paidHeading(page)).toBeFocused();
  await expect(refresh).toHaveCount(0);
  expectTrackingRequests(fixtures, 3);
  expect(
    fixtures.requests
      .filter((r) => r.key.startsWith("POST") && !r.key.endsWith("/track"))
      .map((r) => r.key),
  ).toEqual([
    "POST /orders/create",
    "POST /payments/create",
    "POST /payments/verify",
  ]);
});

test("an application recovers from fee-check downtime and requires review of a changed fee before opening checkout", async ({
  page,
  fixtures,
}) => {
  fixtures.tariffServiceAvailable = false;
  await openApplication(page);
  await expect(
    page.getByRole("heading", { name: "Application fee could not be checked" }),
  ).toBeVisible();
  const choose = page.getByLabel("Choose documents");
  const retry = page.getByRole("button", { name: "Try fee check again" });
  const pay = page.getByRole("button", { name: "Continue to payment" });
  await expect(choose).toHaveCount(0);
  await expect(pay).toHaveCount(0);
  fixtures.tariffServiceAvailable = true;
  await retry.click();
  await expect(page.getByText("₹125", { exact: true })).toBeVisible();
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Phone number", { exact: true }).fill(phone);
  await choose.setInputFiles(onePagePdf());
  fixtures.applicationServiceFee = 120;
  await pay.click();
  await expect(page.getByRole("alert")).toContainText(/approved fee changed/i);
  await expect(pay).toHaveCount(0);
  expect(fixtures.orderCreated).toBe(false);
  expect(
    fixtures.requests.filter((r) => r.key.startsWith("POST")).map((r) => r.key),
  ).toEqual(["POST /applications/create"]);

  await retry.click();
  await expect(page.getByText("₹135", { exact: true })).toBeVisible();
  await expect(
    page.getByText("fixture-one-page.pdf", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(name);
  await expect(
    page.getByRole("button", { name: "Complete simulated checkout" }),
  ).toHaveCount(0);
  await pay.click();
  await page
    .getByRole("button", { name: "Complete simulated checkout" })
    .click();
  await expect(paidHeading(page)).toBeVisible();
  await expect(page.getByText("₹135", { exact: true })).toBeVisible();
});

test("staff logout revokes the server session and clears the browser token", async ({ page, fixtures }) => {
  fixtures.approveStaffLogin = true;
  await page.goto("/admin/login");
  await page.getByLabel("Admin email", { exact: true }).fill("qa@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("local-test-only");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(fixtures.requests.filter((r) => r.key === "POST /admin/logout")).toHaveLength(1);
  expect(await page.evaluate(() => sessionStorage.getItem("aa_admin_token"))).toBeNull();
});

test("estimate handles odd duplex pages and carries the chosen options to an uploaded file", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Estimate a print" }).click();
  const estimator = page.getByRole("region", { name: "Estimate your print" });
  const pages = estimator.getByLabel("Pages", { exact: true });
  await pages.fill("0");
  await expect(estimator.getByText("Enter 1–9,999 pages.")).toBeVisible();
  await pages.fill("3");
  await estimator.getByText("Colour", { exact: true }).click();
  await estimator.getByLabel("Print sides").selectOption("double");
  await expect(estimator.getByText("₹13", { exact: true })).toBeVisible();
  await estimator.getByRole("link", { name: "Print with these options" }).click();
  await page.getByLabel("Choose documents").setInputFiles(onePagePdf());
  await expect(page.getByRole("combobox", { name: "Colour", exact: true })).toHaveValue("color");
  await expect(page.getByRole("combobox", { name: "Sides", exact: true })).toHaveValue("double");
});
