import { expect, test } from "@playwright/test";

import type { BrowserContext, Page } from "@playwright/test";

/** A page of `unmount/`, with the uncaught errors it threw. */
interface ProviderPage {
  page: Page;
  errors: Error[];
}

const readEvents = (page: Page) =>
  page.getByRole("list", { name: "Events" }).getByRole("listitem");

const mount = (page: Page) =>
  page.getByRole("button", { name: "Mount", exact: true }).click();

const unmount = (page: Page) =>
  page.getByRole("button", { name: "Unmount" }).click();

const expectReady = (page: Page) =>
  expect(page.getByText("ready", { exact: true })).toBeVisible();

/** Opens a page in its own tab, with nothing mounted yet. */
async function openPage(
  context: BrowserContext,
  url: string,
): Promise<ProviderPage> {
  const page = await context.newPage();
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  // Lets a scenario skip core's retry delays with `fastForward`.
  await page.clock.install();
  await page.goto(url);
  return { page, errors };
}

/** The id the page's peer opened with, once it has. */
async function readPeerId(page: Page): Promise<string> {
  const open = readEvents(page)
    .filter({ hasText: /^open / })
    .last();
  return (await open.innerText()).replace("open ", "");
}

/** Mounts a master and a remote, and waits until they are connected. */
async function connect(context: BrowserContext, path: string, query = "") {
  const master = await openPage(context, `${path}${query}`);
  await mount(master.page);
  await expectReady(master.page);
  const masterId = await readPeerId(master.page);

  const remote = await openPage(context, `${path}${query}#${masterId}`);
  await mount(remote.page);
  await expectReady(remote.page);
  const remoteId = await readPeerId(remote.page);
  await expect(readEvents(master.page)).toHaveText([
    `open ${masterId}`,
    `remote.connect ${remoteId}`,
  ]);
  return { master, masterId, remote, remoteId };
}

for (const framework of ["react", "vue"]) {
  const path = `/${framework}.html`;

  test.describe(framework, () => {
    test("a remote that unmounts leaves the master until it mounts again", async ({
      context,
    }) => {
      const { master, masterId, remote, remoteId } = await connect(
        context,
        path,
      );
      const connected = [`open ${masterId}`, `remote.connect ${remoteId}`];

      await unmount(remote.page);
      const left = [...connected, `remote.disconnect ${remoteId}`];
      await expect(readEvents(master.page)).toHaveText(left);
      await remote.page.clock.fastForward(60_000);

      await mount(remote.page);
      await expectReady(remote.page);
      await expect(readEvents(master.page)).toHaveText([
        ...left,
        `remote.connect ${remoteId}`,
      ]);
      expect([...master.errors, ...remote.errors]).toEqual([]);
    });

    test("a master that unmounts drops its remote, which comes back once it mounts again", async ({
      context,
    }) => {
      const { master, masterId, remote, remoteId } = await connect(
        context,
        path,
      );

      await unmount(master.page);
      await expect(readEvents(remote.page)).toHaveText([
        `open ${remoteId}`,
        "remote.disconnect",
      ]);

      await mount(master.page);
      await expect(
        readEvents(remote.page).filter({ hasText: "remote.reconnect" }),
      ).toHaveCount(1);
      expect(await readPeerId(master.page)).toBe(masterId);
      expect([...master.errors, ...remote.errors]).toEqual([]);
    });

    test("a remote that unmounts while it looks for its master stops looking", async ({
      context,
    }) => {
      const { page, errors } = await openPage(context, `${path}#no-such-id`);
      await mount(page);
      await readPeerId(page);

      await unmount(page);
      await page.clock.fastForward(60_000);
      expect(errors).toEqual([]);
    });
  });
}

test("under StrictMode, a master and its remote connect once", async ({
  context,
}) => {
  // StrictMode unmounts each provider while its peer still waits for its id.
  // `connect` checks that a single peer opened and a single remote arrived.
  const { master, masterId, remote, remoteId } = await connect(
    context,
    "/react.html",
    "?strict",
  );
  await expect(readEvents(remote.page)).toHaveText([`open ${remoteId}`]);

  // The ids are stored by now, so both peers of the page ask for the same one.
  await remote.page.reload();
  await mount(remote.page);
  await expectReady(remote.page);
  await expect(readEvents(remote.page)).toHaveText([`open ${remoteId}`]);
  await expect(readEvents(master.page)).toHaveText([
    `open ${masterId}`,
    `remote.connect ${remoteId}`,
    `remote.disconnect ${remoteId}`,
    `remote.connect ${remoteId}`,
  ]);
  expect([...master.errors, ...remote.errors]).toEqual([]);
});
