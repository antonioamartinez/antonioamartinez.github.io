import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ORIGIN = "https://antonioamartinez.github.io";
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Collects script errors and failed same-origin requests.
function watchPage(page, { console: logConsole = true } = {}) {
  const problems = [];
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  if (logConsole) page.on("console", (m) => { if (m.type() === "error") problems.push(`console error: ${m.text()}`); });
  page.on("response", (r) => {
    if (r.url().startsWith("http://localhost") && r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });
  return problems;
}

test.describe("smoke", () => {
  test("home page loads with no errors", async ({ page }) => {
    const problems = watchPage(page);
    await page.goto("/");
    await expect(page).toHaveTitle(/Antonio Martinez/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Antonio Martinez");
    await expect(page.locator("#tour-nav li")).toHaveCount(6);
    expect(problems).toEqual([]);
  });

  test("linked files are served", async ({ request }) => {
    for (const [path, type] of [["/resume.pdf", "application/pdf"], ["/link-preview.png", "image/png"]]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"], path).toContain(type);
    }
  });

  test("page still works when Google Fonts is blocked", async ({ page }) => {
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    // Chrome logs each blocked font request as a console error, so only script errors count here.
    const problems = watchPage(page, { console: false });
    await page.goto("/");
    await expect(page.locator("#tour-nav li")).toHaveCount(6);
    await page.locator("#qty").fill("3");
    await page.locator("#reason").fill("Fonts blocked");
    await page.locator("#receive").click();
    await expect(page.locator("#qoh")).toHaveText("17");
    expect(problems).toEqual([]);
  });

  test("page renders and the demo works on a slow connection", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "network throttling uses the Chrome DevTools Protocol");
    test.setTimeout(60_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    // Roughly a slow 3G link: 400 ms round trips, 50 KB/s down, 25 KB/s up.
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 25 * 1024,
    });
    // Google Fonts can time out on a link this slow, which the fonts test above covers,
    // so only script errors and failed same-origin requests count here.
    const problems = watchPage(page, { console: false });
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Antonio Martinez", { timeout: 20_000 });
    await page.locator("#qty").fill("3");
    await page.locator("#reason").fill("Slow network");
    await page.locator("#receive").click();
    await expect(page.locator("#qoh")).toHaveText("17");
    expect(problems).toEqual([]);
  });

  test("no horizontal scrolling", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("unknown paths get the 404 page", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("MVVM demo", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/"); });

  test("buttons stay disabled until quantity and reason are valid", async ({ page }) => {
    await expect(page.locator("#receive")).toBeDisabled();
    await page.locator("#qty").fill("5");
    await expect(page.locator("#receive")).toBeDisabled();
    await page.locator("#reason").fill("Line 3 build");
    await expect(page.locator("#receive")).toBeEnabled();
    await expect(page.locator("#issue")).toBeEnabled();
  });

  test("receive adds stock, records the movement and clears the inputs", async ({ page }) => {
    await page.locator("#qty").fill("5");
    await page.locator("#reason").fill("Line 3 build");
    await page.locator("#receive").click();
    await expect(page.locator("#qoh")).toHaveText("19");
    await expect(page.locator("#moves tr").first()).toContainText("+5");
    await expect(page.locator("#moves tr").first()).toContainText("Line 3 build");
    await expect(page.locator("#qty")).toHaveValue("");
    await expect(page.locator("#reason")).toHaveValue("");
  });

  test("issuing more than on hand shows an error and changes nothing", async ({ page }) => {
    await page.locator("#qty").fill("50");
    await page.locator("#reason").fill("Too many");
    await page.locator("#issue").click();
    await expect(page.locator("#qty-err")).toHaveText("Only 14 on hand, so 50 cannot be issued.");
    await expect(page.locator("#qty")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#qoh")).toHaveText("14");
  });

  test("invalid quantity is flagged", async ({ page }) => {
    await page.locator("#qty").fill("abc");
    await expect(page.locator("#qty-err")).toHaveText("Enter a whole number above 0.");
    await expect(page.locator("#receive")).toBeDisabled();
  });

  test("low stock badge appears at the reorder level", async ({ page }) => {
    await expect(page.locator("#low")).toBeHidden();
    await page.locator("#qty").fill("4");
    await page.locator("#reason").fill("Line 3 build");
    await page.locator("#issue").click();
    await expect(page.locator("#qoh")).toHaveText("10");
    await expect(page.locator("#low")).toBeVisible();
  });
});

test.describe("SEO files", () => {
  test("robots.txt points at the sitemap", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    expect(body).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  test("every sitemap URL exists", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(0);
    for (const loc of locs) {
      expect(loc.startsWith(`${ORIGIN}/`), loc).toBe(true);
      const res = await request.get(loc.slice(ORIGIN.length));
      expect(res.status(), loc).toBe(200);
    }
  });

  test("canonical URL, Open Graph URL and structured data agree", async ({ page }) => {
    await page.goto("/");
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical).toBe(`${ORIGIN}/`);
    expect(await page.locator('meta[property="og:url"]').getAttribute("content")).toBe(canonical);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(ld["@type"]).toBe("Person");
    expect(ld.name).toBe(await page.getByRole("heading", { level: 1 }).textContent());
    expect(ld.url).toBe(canonical);
    const profileLinks = await page.locator("header .links a[href^='https://']").evaluateAll((as) => as.map((a) => a.href));
    expect(ld.sameAs.sort()).toEqual(profileLinks.sort());
  });

  test("structured data only states what the page shows", async ({ page }) => {
    await page.goto("/");
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    await expect(page.locator(".role")).toContainText(ld.jobTitle);
    const text = await page.evaluate(() => document.body.innerText);
    for (const school of ld.alumniOf) expect(text, school.name).toContain(school.name);
    const stack = (await page.locator(".titleblock div", { has: page.locator(".label", { hasText: /^Core stack$/ }) }).locator(".val").textContent())
      .split(",").map((s) => s.trim());
    for (const topic of ld.knowsAbout) expect(stack, topic).toContain(topic);
    expect(text).toContain(ld.worksFor.name);
  });
});

test.describe("accessibility", () => {
  for (const scheme of ["light", "dark"]) {
    test(`home page has no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.locator("#theme")).toHaveText(scheme === "dark" ? "Light" : "Dark");
      const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
      expect(bg).toBe(scheme === "dark" ? "#0d141c" : "#f6f7f4");
      await page.locator(".bars").last().scrollIntoViewIfNeeded();
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    });

    test(`404 page has no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/no-such-page");
      const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
      expect(bg).toBe(scheme === "dark" ? "#0d141c" : "#f6f7f4");
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    });
  }

  test("demo error state has no axe violations", async ({ page }) => {
    await page.goto("/");
    await page.locator("#qty").fill("abc");
    await expect(page.locator("#qty-err")).not.toBeEmpty();
    const { violations } = await new AxeBuilder({ page }).include("#demo").withTags(WCAG).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  });
});

// Makes live requests to github.com, so it is kept out of npm test and the PR
// gate. Run it with npm run test:links (the weekly links workflow does).
test.describe("external links", () => {
  // LinkedIn answers automated requests with status 999, so only GitHub links are checked.
  test("GitHub links resolve", { tag: "@external" }, async ({ page, request }) => {
    test.skip(test.info().project.name !== "desktop", "checked once");
    await page.goto("/");
    const hrefs = [...new Set(await page.locator("a[href^='https://github.com/']").evaluateAll((as) => as.map((a) => a.href)))];
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBe(200);
    }
  });
});
