import { devices, expect, test } from "@playwright/test";

import type { Page } from "@playwright/test";

const MASTER_PAGES = [
  "/counter-vanilla/master.html",
  "/counter-react/index.html",
  "/counter-vue/index.html",
  "/accelerometer-3d/index.html",
];

const notice = (page: Page) =>
  page.getByRole("dialog", { name: "This device is the screen" });

/** Waits for the footer, which each page renders along with the notice. */
const expectRendered = (page: Page) =>
  expect(page.getByText("labs.topheman.com")).toBeVisible();

test.describe("on a phone", () => {
  const { defaultBrowserType: _, ...phone } = devices["Pixel 7"]!;
  test.use(phone);

  for (const path of MASTER_PAGES) {
    test(`${path} says it is the screen, once per tab`, async ({
      context,
      page,
    }) => {
      await page.goto(path);
      await expect(notice(page)).toBeVisible();
      await notice(page)
        .getByRole("button", { name: "Use this device as the screen" })
        .click();
      await expect(notice(page)).toBeHidden();

      await page.reload();
      await expectRendered(page);
      await expect(notice(page)).toBeHidden();

      const link = page.getByRole("link", { name: "click here" });
      await expect(link).toHaveAttribute("href", /#.+/);
      const remote = await context.newPage();
      await remote.goto(
        await link.evaluate((element: HTMLAnchorElement) => element.href),
      );
      await expectRendered(remote);
      await expect(notice(remote)).toBeHidden();
    });
  }

  test("the notice opens the share sheet with the link of the page", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const shared: ShareData[] = [];
      Object.assign(window, { shared });
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true,
        value: async (data: ShareData) => void shared.push(data),
      });
    });
    await page.goto("/counter-react/index.html");
    await notice(page)
      .getByRole("button", { name: "Send the link to another device" })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { shared: ShareData[] }).shared,
        ),
      )
      .toEqual([{ title: await page.title(), url: page.url() }]);
    await expect(notice(page)).toBeVisible();
  });

  test("without a share sheet, the notice copies the link", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
    });
    await page.goto("/counter-react/index.html");
    await notice(page).getByRole("button", { name: "Copy the link" }).click();
    await expect(notice(page).getByRole("status")).toHaveText("Link copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      page.url(),
    );
  });

  test("the notice links to the how-it-works page", async ({ page }) => {
    await page.goto("/counter-react/index.html");
    await notice(page).getByRole("link", { name: "See how it works" }).click();
    await expect(page).toHaveURL("/how-it-works/");
  });
});

test("a computer gets no notice", async ({ page }) => {
  for (const path of MASTER_PAGES) {
    await page.goto(path);
    await expectRendered(page);
    await expect(notice(page)).toBeHidden();
  }
});
