import { expect, test as base } from "@playwright/test";

import type { BrowserContext, Page, WebSocketRoute } from "@playwright/test";

export type DemoMode = "vanilla" | "react" | "vue";

/** Set per Playwright project, one project per demo mode. */
export interface DemoOptions {
  demoMode: DemoMode;
}

/** An event as the demos push it into `<console-display>`. */
export interface DemoEvent {
  event: string;
  /** `attempt` comes with `remote.reconnecting` alone. */
  payload: { id: string; attempt?: number };
  /**
   * Only the `open` event carries one, which is why that event is matched
   * through `waitForPeerId` rather than compared whole.
   */
  comment?: string;
  /** Only `error` events carry one: the peerjs error, as far as it serializes. */
  error?: { type?: string };
}

export interface RemotePeer {
  page: Page;
  peerId: string;
}

export interface ConnectedDemo {
  mode: DemoMode;
  masterPage: Page;
  masterPeerId: string;
  /** The three remotes opened by the background, in the order they connected. */
  remotes: RemotePeer[];
}

const MASTER_PAGES: Record<DemoMode, { url: string; title: string }> = {
  vanilla: {
    url: "/counter-vanilla/master.html",
    title: "webrtc-remote-control / demo / vanilla / counter",
  },
  react: {
    url: "/counter-react/index.html",
    title: "webrtc-remote-control / demo / react / counter",
  },
  vue: {
    url: "/counter-vue/index.html",
    title: "webrtc-remote-control / demo / vue / counter",
  },
};

const REMOTE_COUNT = 3;

/**
 * The demos hand `<console-display>` a plain array, but the vue one hands it a
 * reactive proxy, which does not survive Playwright's structured clone. Both
 * survive `JSON.stringify` inside the page, which is what the Jest suite did
 * too.
 */
export async function readEvents(page: Page): Promise<DemoEvent[]> {
  const serialized = await page.evaluate(() =>
    JSON.stringify(document.querySelector("console-display")?.data ?? []),
  );
  const entries = JSON.parse(serialized) as { payload: DemoEvent }[];
  return entries.map((entry) => entry.payload);
}

async function readRemotesList(page: Page): Promise<unknown> {
  const serialized = await page.evaluate(() =>
    JSON.stringify(
      (document.querySelector("remotes-list")?.data ?? []).map(
        ({ peerId, counter }) => ({ peerId, counter }),
      ),
    ),
  );
  return JSON.parse(serialized) as unknown;
}

/**
 * `<console-display>` shows the newest event first, so `expected[0]` is the
 * most recent one. Waits for the events to arrive rather than sleeping for a
 * fixed budget first.
 */
export async function expectLatestEvents(
  page: Page,
  expected: DemoEvent[],
): Promise<void> {
  await expect
    .poll(async () => (await readEvents(page)).slice(0, expected.length))
    .toEqual(expected);
}

/**
 * The same, for a batch of events that all land at once and whose order is not
 * meaningful - the three `remote.connect` events a reloaded master receives.
 */
export async function expectLatestEventsUnordered(
  page: Page,
  expected: DemoEvent[],
): Promise<void> {
  const byId = (events: DemoEvent[]) =>
    [...events].sort((a, b) => a.payload.id.localeCompare(b.payload.id));
  await expect
    .poll(async () => byId((await readEvents(page)).slice(0, expected.length)))
    .toEqual(byId(expected));
}

/**
 * Asserts the order the latest events arrived in, by name only.
 *
 * Runs of the same event are collapsed first, because how many
 * `remote.reconnecting` entries an outage produces depends on how many
 * attempts it took - one here, more on a loaded machine. The sequence is the
 * meaningful part; pinning the count would only buy a flaky test. The payloads
 * of that event are pinned precisely in core's unit tests instead.
 */
export async function expectLatestEventSequence(
  page: Page,
  expected: string[],
): Promise<void> {
  const collapse = (events: DemoEvent[]) =>
    events
      .map((event) => event.event)
      .filter((name, index, names) => name !== names[index - 1]);
  await expect
    .poll(async () =>
      collapse(await readEvents(page)).slice(0, expected.length),
    )
    .toEqual(expected);
}

/** Waits for a peer to open and returns the id it was given. */
export async function waitForPeerId(page: Page): Promise<string> {
  await expect
    .poll(async () => (await readEvents(page))[0]?.event)
    .toBe("open");
  const opened = (await readEvents(page))[0];
  if (opened?.event !== "open") {
    throw new Error("the peer reported an open event and then lost it");
  }
  return opened.payload.id;
}

export async function expectRemoteCounters(
  masterPage: Page,
  remotes: RemotePeer[],
  counters: number[],
): Promise<void> {
  const expected = remotes.slice(0, counters.length).map((remote, index) => ({
    counter: counters[index],
    peerId: remote.peerId,
  }));
  await expect.poll(async () => readRemotesList(masterPage)).toEqual(expected);
}

/**
 * The same assertion, without depending on the order the master lists remotes
 * in. After the master reloads, its remotes rejoin in whatever order they win
 * the race in, so only an unordered comparison is stable there.
 */
export async function expectRemoteCountersUnordered(
  masterPage: Page,
  remotes: RemotePeer[],
  counters: number[],
): Promise<void> {
  const byPeerId = (a: { peerId: string }, b: { peerId: string }) =>
    a.peerId.localeCompare(b.peerId);
  const expected = remotes
    .slice(0, counters.length)
    .map((remote, index) => ({
      counter: counters[index],
      peerId: remote.peerId,
    }))
    .sort(byPeerId);
  await expect
    .poll(async () => {
      const actual = await readRemotesList(masterPage);
      return Array.isArray(actual)
        ? [...(actual as { peerId: string }[])].sort(byPeerId)
        : actual;
    })
    .toEqual(expected);
}

/**
 * The QR code is the only way onto the demo from a phone, and the only thing in
 * the repo that reads `qrcode-display`'s `data`. Nothing else asserts it: every
 * scenario below reaches its remotes through the `.open-remote` href instead,
 * which is exactly how a stringified url - `"http://..."`, quotes included -
 * sat in the react masters' QR codes from React 18 until it was found by hand.
 * Comparing the attribute against the link both pages build from the same peer
 * id is the cheap guard against that; decoding the rendered image would be
 * closer to what a phone scans and much more work.
 */
export async function expectQrcodeMatchesRemoteLink(
  masterPage: Page,
): Promise<void> {
  const href = await masterPage
    .locator(".open-remote")
    .evaluate((el: HTMLAnchorElement) => el.href);
  await expect
    .poll(() =>
      masterPage
        .locator("qrcode-display")
        .evaluate((el) => el.getAttribute("data")),
    )
    .toBe(href);
}

/**
 * Every peer is its own tab of one browser context, which is how the Jest suite
 * ran too: Chromium keeps sessionStorage per tab, so each peer gets its own
 * stored id even though they share a context.
 */
export async function openRemote(
  context: BrowserContext,
  masterPage: Page,
): Promise<RemotePeer> {
  const link = masterPage.locator(".open-remote");
  // The master only fills the link in once its own peer is open. In the react
  // and vue demos the href is a bare `#<peerId>` fragment on the master's own
  // url, so read the resolved property rather than the attribute.
  await expect
    .poll(() =>
      link.evaluate((el: HTMLAnchorElement) => el.getAttribute("href")),
    )
    .toBeTruthy();
  const href = await link.evaluate((el: HTMLAnchorElement) => el.href);

  const page = await context.newPage();
  await page.goto(href);
  const peerId = await waitForPeerId(page);
  await expectLatestEvents(masterPage, [
    { event: "remote.connect", payload: { id: peerId } },
  ]);
  return { page, peerId };
}

/** What the page currently shows in its error box, if anything. */
export async function readErrors(page: Page): Promise<string[]> {
  const serialized = await page.evaluate(() =>
    JSON.stringify(document.querySelector("errors-display")?.data ?? []),
  );
  return JSON.parse(serialized) as string[];
}

/**
 * Routes the signaling sockets of the pages `context` opens from now on, and
 * returns a function that closes them, or only the one of `peerId` when given.
 * Data channels are untouched. A socket stays connecting until the promise
 * `beforeOpen` returns for its peer id resolves.
 */
export async function routeSignaling(
  context: BrowserContext,
  beforeOpen?: (peerId: string | null) => Promise<void> | undefined,
): Promise<(peerId?: string) => Promise<void>> {
  const sockets: WebSocketRoute[] = [];
  await context.routeWebSocket(/\/peerjs\?/, async (socket) => {
    sockets.push(socket);
    await beforeOpen?.(new URL(socket.url()).searchParams.get("id"));
    socket.connectToServer();
  });
  return async (peerId) => {
    const cut = sockets.filter(
      (socket) =>
        !peerId || new URL(socket.url()).searchParams.get("id") === peerId,
    );
    expect(cut.length).toBeGreaterThan(0);
    await Promise.all(cut.map((socket) => socket.close()));
  };
}

/** What the signaling server answers instead of `OPEN` when it refuses an id. */
const REFUSALS = new Set(["ID-TAKEN", "INVALID-KEY", "ERROR"]);

/**
 * Registers `id` on the local signaling server from Node, the way a page whose
 * socket the server has not seen close yet does. Rejects with the server's
 * answer when the id is still taken.
 */
function hold(id: string): Promise<WebSocket> {
  const socket = new WebSocket(
    `ws://localhost:9000/myapp/peerjs?key=peerjs&id=${id}&token=holder`,
  );
  return new Promise((resolve, reject) => {
    // Offers the remotes send to the id arrive here too, even before `OPEN`.
    socket.addEventListener("message", (event) => {
      const { type } = JSON.parse(String(event.data)) as { type: string };
      if (type === "OPEN") {
        resolve(socket);
      } else if (REFUSALS.has(type)) {
        socket.close();
        reject(new Error(type));
      }
    });
    socket.addEventListener("error", () => reject(new Error("socket error")));
  });
}

/** Takes `id` as soon as the page that held it has left the server. */
export async function holdOnceFree(id: string): Promise<WebSocket> {
  let holder: WebSocket | undefined;
  await expect
    .poll(async () => {
      holder = await hold(id).catch(() => undefined);
      return holder !== undefined;
    })
    .toBe(true);
  if (!holder) {
    throw new Error(`could not hold ${id}`);
  }
  return holder;
}

/** Makes the page believe it is hidden or shown, without suspending it. */
export async function setVisibility(
  page: Page,
  state: DocumentVisibilityState,
): Promise<void> {
  await page.evaluate((visibilityState) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: visibilityState,
    });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, state);
}

/** Opens the master page of a demo mode and waits for its peer id. */
export async function openMaster(
  context: BrowserContext,
  mode: DemoMode,
): Promise<{ masterPage: Page; masterPeerId: string }> {
  const { url, title } = MASTER_PAGES[mode];
  const masterPage = await context.newPage();
  await masterPage.goto(url);
  await expect(masterPage).toHaveTitle(title);
  const masterPeerId = await waitForPeerId(masterPage);
  return { masterPage, masterPeerId };
}

/** A browser of its own, which can be frozen without touching the other peers. */
export interface FreezableBrowser {
  context: BrowserContext;
  /** Stops every process of the browser: its peers go silent without closing. */
  freeze: () => void;
  thaw: () => void;
}

export const test = base.extend<
  DemoOptions & { demo: ConnectedDemo; freezable: FreezableBrowser }
>({
  demoMode: ["vanilla", { option: true }],

  // Chromium's network emulation does not cut an open data channel, so a frozen
  // browser stands in for a phone that lost its network. Playwright starts the
  // browser in its own process group, hence the negative pid.
  freezable: async ({ browser, launchOptions, baseURL }, use) => {
    const type = browser.browserType();
    const server = await type.launchServer(launchOptions);
    const { pid } = server.process();
    if (pid === undefined) {
      throw new Error("the second browser has no process id");
    }
    const freeze = () => {
      process.kill(-pid, "SIGSTOP");
    };
    const thaw = () => {
      process.kill(-pid, "SIGCONT");
    };
    try {
      const connected = await type.connect(server.wsEndpoint());
      const context = await connected.newContext({ baseURL });
      await use({ context, freeze, thaw });
    } finally {
      thaw();
      await server.close();
    }
  },

  // The Background of the old `connection.feature`: open the demo home page and
  // the master page, then connect three remotes. Teardown is Playwright's -
  // closing the context closes every page, which is what "I close every pages"
  // did by hand.
  demo: async ({ context, demoMode }, use) => {
    const homePage = await context.newPage();
    await homePage.goto("/");
    await expect(homePage).toHaveTitle(/webrtc-remote-control/);

    const { masterPage, masterPeerId } = await openMaster(context, demoMode);
    await expectQrcodeMatchesRemoteLink(masterPage);

    const remotes: RemotePeer[] = [];
    for (let index = 0; index < REMOTE_COUNT; index += 1) {
      remotes.push(await openRemote(context, masterPage));
      await expectRemoteCounters(
        masterPage,
        remotes,
        remotes.map(() => 0),
      );
    }

    await use({ mode: demoMode, masterPage, masterPeerId, remotes });
  },
});

export { expect } from "@playwright/test";
