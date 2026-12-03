import { test, expect } from "./fixtures.mjs";

const services = [
  {
    name: "Document printing",
    image: "print.webp",
    action: "Start a print order",
    href: "/print",
    destination: "Print & Xerox order",
    words: /colou?r|print|sided/i,
  },
  {
    name: "Xerox copies",
    image: "xerox.webp",
    action: "Start a Xerox order",
    href: "/print?service=xerox",
    destination: "Xerox copies",
    words: /cop(?:y|ies)|xerox/i,
  },
  {
    name: "Lamination & binding",
    image: "finishing.webp",
    action: "See finishing options",
    href: "/print#finishing-options",
    destination: "Print & Xerox order",
    words: /laminat|bind|finish/i,
  },
  {
    name: "Application assistance",
    image: "applications.webp",
    action: "Browse application notices",
    href: "/services?section=jobs",
    destination: "Services",
    words: /notice|application|forms/i,
  },
  {
    name: "Track an order",
    image: "track.webp",
    action: "Check order status",
    href: "/track",
    destination: "Track an order",
    words: /order|status|reference/i,
  },
];

const galleryFor = (page) =>
  page.getByRole("figure", { name: "Service gallery" });
const headerFor = (page, service) =>
  page.getByRole("button", { name: service.name, exact: true });

async function expectSelected(page, service) {
  const header = headerFor(page, service);
  await expect(header).toHaveAttribute("aria-expanded", "true");
  for (const other of services.filter((entry) => entry !== service)) {
    await expect(headerFor(page, other)).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  }
  const id = await header.getAttribute("aria-controls");
  expect(id, "the expanded control references its own panel").toMatch(/\S+/);
  const panel = page.getByRole("region", { name: service.name, exact: true });
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("id", id);
  const action = panel.getByRole("link", { name: service.action, exact: true });
  await expect(action).toBeVisible();
  await expect(action).toHaveAttribute("href", service.href);
  return { action, panel };
}

test("the five home services update their copy and local photos and lead to working screens", async ({
  page,
}, testInfo) => {
  const images = new Map();
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (
      url.pathname.startsWith("/visuals/") &&
      response.request().resourceType() === "image"
    ) {
      images.set(url.pathname, response);
    }
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Choose a service" }),
  ).toBeVisible();
  const gallery = galleryFor(page);
  const photos = new Set();
  const captions = new Set();
  const descriptions = new Set();
  for (const service of services) {
    await test.step(service.name, async () => {
      // Verify the default selection without silently opening it.
      if (service !== services[0]) {
        if (testInfo.project.use.hasTouch) await headerFor(page, service).tap();
        else await headerFor(page, service).click();
      }
      const { action, panel } = await expectSelected(page, service);
      const description = (await panel.innerText())
        .replace(await action.innerText(), "")
        .trim();
      expect(description).toMatch(service.words);
      descriptions.add(description);
      const caption = gallery.locator("figcaption");
      await expect(caption).toBeVisible();
      await expect(
        caption.getByText(service.name, { exact: true }),
      ).toBeVisible();
      captions.add((await caption.innerText()).trim());

      const photo = gallery.locator("img:visible");
      const slug = service.image.replace(".webp", "");
      await expect(photo).toHaveCount(1);
      await expect
        .poll(() =>
          photo.evaluate((img) => {
            const url = new URL(img.currentSrc || img.src, document.baseURI);
            return {
              local: url.origin === location.origin,
              source: url.pathname,
              decoded:
                img.complete && img.naturalWidth > 0 && img.naturalHeight > 0,
            };
          }),
        )
        .toEqual({
          local: true,
          source: expect.stringMatching(
            new RegExp(`^/visuals/${slug}(?:-720)?\\.webp$`),
          ),
          decoded: true,
        });
      const source = await photo.evaluate(
        (img) => new URL(img.currentSrc).pathname,
      );
      const response = images.get(source);
      expect(response?.ok(), "an actual local photo request succeeded").toBe(
        true,
      );
      expect(response.headers()["content-type"]).toMatch(/^image\/webp\b/);
      expect(
        (await response.body()).byteLength,
        "individual photo is web-sized",
      ).toBeLessThan((source.endsWith("-720.webp") ? 100 : 250) * 1024);
      const thumbnail = panel.locator("img");
      await expect(thumbnail).toHaveAttribute(
        "src",
        `/visuals/${slug}-240.webp`,
      );
      await expect
        .poll(() =>
          thumbnail.evaluate((img) => img.complete && img.naturalWidth > 0),
        )
        .toBe(true);
      photos.add(await photo.evaluate((img) => img.currentSrc));
      if (
        process.env.AA_E2E_CAPTURE === "1" &&
        ["print.webp", "xerox.webp"].includes(service.image)
      ) {
        await page.screenshot({
          path: testInfo.outputPath(`home-${slug}.png`),
          animations: "disabled",
          fullPage: true,
        });
      }
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
    });
  }
  expect(photos.size).toBe(services.length);
  expect(captions.size).toBe(services.length);
  expect(descriptions.size).toBe(services.length);
  for (const service of services) {
    await test.step(`Open ${service.name}`, async () => {
      await page.goto("/");
      if (service !== services[0]) await headerFor(page, service).click();
      const { action } = await expectSelected(page, service);
      await action.click();
      await expect(page).toHaveURL(new URL(service.href, page.url()).href);
      await expect(
        page.getByRole("heading", {
          name: service.destination,
          level: 1,
          exact: true,
        }),
      ).toBeVisible();
      if (service.image === "finishing.webp") {
        await expect(page.locator("#finishing-options")).toBeInViewport();
      } else if (service.image === "applications.webp") {
        await expect(
          page.getByRole("heading", { name: "Synthetic application notice" }),
        ).toBeVisible();
      } else if (service.image === "track.webp") {
        await expect(
          page.getByLabel("Order number", { exact: true }),
        ).toBeVisible();
      } else {
        await expect(page.getByLabel("Choose documents")).toBeAttached();
      }
    });
  }
});

test("the home service selector supports keyboard focus, opening, closing, and manual gallery controls", async ({
  page,
}) => {
  await page.goto("/");
  const [print, xerox, , application, track] = services;
  const printButton = headerFor(page, print);
  const xeroxButton = headerFor(page, xerox);
  const trackButton = headerFor(page, track);
  await (await expectSelected(page, print)).action.press("Shift+Tab");
  await expect(printButton).toBeFocused();
  await printButton.press("ArrowDown");
  await expect(xeroxButton).toBeFocused();
  await expect(printButton).toHaveAttribute("aria-expanded", "true");
  await xeroxButton.press("Enter");
  const { panel, action } = await expectSelected(page, xerox);
  await expect(xeroxButton).toBeFocused();
  await xeroxButton.press("Tab");
  await expect(action).toBeFocused();
  await action.press("Shift+Tab");
  await expect(xeroxButton).toBeFocused();
  await xeroxButton.press("Space");
  await expect(xeroxButton).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
  await xeroxButton.press("End");
  await expect(trackButton).toBeFocused();
  await trackButton.press("Space");
  await expectSelected(page, track);
  await trackButton.press("ArrowUp");
  const applicationButton = headerFor(page, application);
  await expect(applicationButton).toBeFocused();
  await applicationButton.press("Home");
  await expect(printButton).toBeFocused();
  await printButton.press("Enter");
  await expectSelected(page, print);

  const gallery = galleryFor(page);
  const next = gallery.getByRole("button", {
    name: "Next service",
    exact: true,
  });
  const previous = gallery.getByRole("button", {
    name: "Previous service",
    exact: true,
  });
  await next.press("Enter");
  await expectSelected(page, xerox);
  await expect(next).toBeFocused();
  await previous.press("Enter");
  await expectSelected(page, print);
  await expect(previous).toBeFocused();
});

test("the service switch remains interactive while reduced motion removes visible transitions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const service = services[2];
  const header = headerFor(page, service);
  await header.click();
  const { panel, action } = await expectSelected(page, service);
  const gallery = galleryFor(page);
  for (const target of [
    header,
    panel,
    action,
    gallery,
    gallery.locator("img:visible"),
    gallery.locator("figcaption"),
  ]) {
    const motion = await target.evaluate((element) => {
      const effective = (value) =>
        value
          .split(",")
          .map(
            (time) =>
              parseFloat(time) * (time.trim().endsWith("ms") ? 1 : 1000),
          );
      const styles = [
        getComputedStyle(element),
        getComputedStyle(element, "::before"),
        getComputedStyle(element, "::after"),
      ];
      return Math.max(
        ...styles.flatMap((style) => [
          ...effective(style.animationDuration),
          ...effective(style.transitionDuration),
        ]),
      );
    });
    expect(motion).toBeLessThanOrEqual(20);
  }
});

test("search, navigation, and the hero remain usable at narrow phone and tablet breakpoints", async ({
  page,
}, testInfo) => {
  const widths = testInfo.project.use.hasTouch ? [320, 393] : [800, 900, 950];
  for (const width of widths) {
    await test.step(`${width}px`, async () => {
      await page.setViewportSize({ width, height: 852 });
      await page.goto("/");
      const input = page.getByRole("combobox", { name: "Search features" });
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      const links = nav.getByRole("link");
      await expect(links).toHaveCount(4);
      for (const control of [
        input,
        ...(await links.all()),
        galleryFor(page),
        headerFor(page, services[0]),
      ]) {
        await expect(control).toBeVisible();
        const rect = await control.boundingBox();
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      await input.click();
      const list = page.getByRole("listbox", { name: "Available features" });
      await expect(
        list.getByRole("option", { name: /Document printing/ }),
      ).toBeVisible();
      const menu = await list.boundingBox();
      expect(menu.x).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width).toBeLessThanOrEqual(width + 1);
      await input.press("Escape");
      await nav.getByRole("link", { name: "Services", exact: true }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Services" }),
      ).toBeVisible();
    });
  }
});

test("each service image selects its preview and its hero photo opens the matching workflow", async ({ page }) => {
  for (const [i, service] of services.entries()) {
    await page.goto("/");
    const tile = headerFor(page, service);
    if (i > 0) await tile.locator("img").click();
    await expectSelected(page, service);
    const hero = galleryFor(page).getByRole("link", { name: "Open " + service.name, exact: true });
    await expect(hero).toHaveAttribute("href", service.href);
    const photo = hero.locator("img");
    const size = await photo.boundingBox();
    await photo.click({ position: { x: Math.floor(size.width * .85), y: Math.floor(size.height * .52) } });
    await expect(page).toHaveURL(new URL(service.href, page.url()).href);
  }
});
