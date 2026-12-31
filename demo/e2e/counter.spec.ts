import {
  expect,
  expectLatestEventSequence,
  expectLatestEvents,
  expectLatestEventsUnordered,
  expectRemoteCounters,
  expectRemoteCountersUnordered,
  holdOnceFree,
  openMaster,
  openRemote,
  readErrors,
  readEvents,
  routeSignaling,
  setVisibility,
  test,
  waitForPeerId,
} from "./fixtures";

import type { Page } from "@playwright/test";
import type { DemoMode, RemotePeer } from "./fixtures";

const COUNTER_CONTROLS = {
  increment: ".counter-control-add",
  decrement: ".counter-control-sub",
} as const;

async function click(
  remote: RemotePeer,
  action: keyof typeof COUNTER_CONTROLS,
  times: number,
): Promise<void> {
  const control = remote.page.locator(COUNTER_CONTROLS[action]);
  for (let i = 0; i < times; i += 1) {
    await control.click();
  }
}

/** The line of a remote in the master's list. */
function remoteRow(masterPage: Page, { peerId }: RemotePeer) {
  return masterPage
    .locator("remotes-list")
    .getByRole("listitem")
    .filter({ hasText: peerId });
}

/**
 * Both roles store the id their peer was given, under a key namespaced by demo
 * mode, so a reload rejoins as the same peer. The reconnection scenario below
 * depends on it.
 */
async function expectStoredPeerId(
  { page, peerId }: { page: RemotePeer["page"]; peerId: string },
  mode: DemoMode,
): Promise<void> {
  const stored = await page.evaluate(
    (key) => sessionStorage.getItem(key),
    `webrtc-remote-control-peer-id-${mode}`,
  );
  expect(stored).toBe(peerId);
}

test("connects three remotes to the master", async ({ demo }) => {
  // The fixture is the assertion: it opens the master, opens three remotes and
  // checks each one against the master's event log and remote list as it
  // arrives. All that is left is that every peer kept its id.
  await expectStoredPeerId(
    { page: demo.masterPage, peerId: demo.masterPeerId },
    demo.mode,
  );
  for (const remote of demo.remotes) {
    await expectStoredPeerId(remote, demo.mode);
  }
});

test("forwards each remote's counter events to the master", async ({
  demo,
}) => {
  const [first, second, third] = demo.remotes;
  if (!first || !second || !third) {
    throw new Error("the background did not connect three remotes");
  }

  await click(first, "increment", 3);
  await click(second, "increment", 5);
  await click(third, "decrement", 2);

  await expectRemoteCounters(demo.masterPage, demo.remotes, [3, 5, -2]);
});

test("reconnects peers after a reload", async ({ demo }) => {
  const reloaded = demo.remotes[1];
  if (!reloaded) {
    throw new Error("the background did not connect three remotes");
  }

  // A remote that reloads comes back on the same peer id, and the master sees
  // it drop and rejoin. `expectLatestEvents` reads newest-first, so this
  // array is chronologically disconnect-then-connect: the master closes the
  // stale connection itself as soon as the reconnect arrives, rather than
  // waiting on peerjs's own failure detection, so the drop is deterministic.
  await reloaded.page.reload();
  expect(await waitForPeerId(reloaded.page)).toBe(reloaded.peerId);
  await expectLatestEvents(demo.masterPage, [
    { event: "remote.connect", payload: { id: reloaded.peerId } },
    { event: "remote.disconnect", payload: { id: reloaded.peerId } },
  ]);

  // A master that reloads comes back on its own stored id, and every remote
  // finds its way back to it.
  await demo.masterPage.reload();
  await expectLatestEventsUnordered(
    demo.masterPage,
    demo.remotes.map((remote) => ({
      event: "remote.connect",
      payload: { id: remote.peerId },
    })),
  );
  for (const remote of demo.remotes) {
    // `remote.reconnecting` sits between the two now, which is the point of it:
    // an application has something to show while the retry loop runs, instead
    // of a `peer-unavailable` telling the user to reload mid-recovery.
    await expectLatestEventSequence(remote.page, [
      "remote.reconnect",
      "remote.reconnecting",
      "remote.disconnect",
    ]);
    await expectLatestEvents(remote.page, [
      { event: "remote.reconnect", payload: { id: remote.peerId } },
    ]);
  }

  // `remote.reconnect` firing is not the same thing as a usable remote: the
  // error a lost reconnection race puts on screen disables every control, so a
  // remote can come back on the wire and still be dead to the person holding
  // it. Driving the counter is what tells the two apart.
  //
  // Be honest about the reach of this, though. It does not gate that fix, and
  // it passes with the fix reverted - Chromium here wins the race the retry
  // used to lose, so `peer-unavailable` never fires and the control-disabling
  // state is never entered. Same blind spot as the reconnection scenario
  // itself. What it does guard is the cheaper direction: that a reconnected
  // remote still reaches the master at all.
  const [first, second, third] = demo.remotes;
  if (!first || !second || !third) {
    throw new Error("the background did not connect three remotes");
  }
  await click(first, "increment", 1);
  await click(third, "decrement", 1);

  await expectRemoteCountersUnordered(
    demo.masterPage,
    demo.remotes,
    [1, 0, -1],
  );
});

test("the master sees a remote's connection cut, then resumed", async ({
  demo,
  freezable,
}) => {
  const cut = await openRemote(freezable.context, demo.masterPage);
  const remotes = [...demo.remotes, cut];
  const row = remoteRow(demo.masterPage, cut);
  const ping = row.getByRole("button", { name: "PING" });
  const notAnswering = demo.masterPage.getByText("not answering");
  await expect(ping).toBeEnabled();

  freezable.freeze();
  await expectLatestEvents(demo.masterPage, [
    { event: "remote.interrupted", payload: { id: cut.peerId } },
    { event: "remote.connect", payload: { id: cut.peerId } },
  ]);
  await expectRemoteCounters(demo.masterPage, remotes, [0, 0, 0, 0]);
  await expect(ping).toBeDisabled();
  await expect(row).toContainText("PING 💤 not answering");
  await expect(notAnswering).toHaveCount(1);

  freezable.thaw();
  await expectLatestEvents(demo.masterPage, [
    { event: "remote.resumed", payload: { id: cut.peerId } },
    { event: "remote.interrupted", payload: { id: cut.peerId } },
  ]);
  await expect(ping).toBeEnabled();
  await expect(notAnswering).toHaveCount(0);
  await click(cut, "increment", 2);
  await expectRemoteCounters(demo.masterPage, remotes, [0, 0, 0, 2]);
});

test("a remote back on a new connection is no longer shown as interrupted", async ({
  context,
  demoMode,
  freezable,
}) => {
  const { masterPage } = await openMaster(context, demoMode);
  const cutSignaling = await routeSignaling(freezable.context);
  const cut = await openRemote(freezable.context, masterPage);
  const row = remoteRow(masterPage, cut);

  // Frees the id for the page that comes back. Frozen before the server saw the
  // socket close, the old page would keep it.
  await cutSignaling();
  (await holdOnceFree(cut.peerId)).close();
  freezable.freeze();
  await expect(row).toContainText("not answering");

  const page = await context.newPage();
  await page.addInitScript(([key, id]) => sessionStorage.setItem(key, id), [
    `webrtc-remote-control-peer-id-${demoMode}`,
    cut.peerId,
  ] as const);
  await page.goto(cut.page.url());
  await expectLatestEventSequence(masterPage, [
    "remote.connect",
    "remote.disconnect",
    "remote.interrupted",
  ]);
  await expect(row.getByRole("button", { name: "PING" })).toBeEnabled();
  await expect(row).not.toContainText("not answering");
});

test("a remote sees its connection to the master cut, then resumed", async ({
  context,
  demoMode,
  freezable,
}) => {
  const { masterPage } = await openMaster(freezable.context, demoMode);
  const remote = await openRemote(context, masterPage);

  freezable.freeze();
  await expectLatestEvents(remote.page, [
    { event: "remote.interrupted", payload: { id: remote.peerId } },
  ]);

  freezable.thaw();
  await expectLatestEvents(remote.page, [
    { event: "remote.resumed", payload: { id: remote.peerId } },
    { event: "remote.interrupted", payload: { id: remote.peerId } },
  ]);
  await click(remote, "increment", 2);
  await expectRemoteCounters(masterPage, [remote], [2]);
});

test("a remote that only lost the signaling server stays usable", async ({
  context,
  demoMode,
}) => {
  const { masterPage } = await openMaster(context, demoMode);
  const cutSignaling = await routeSignaling(context);
  const remote = await openRemote(context, masterPage);

  await cutSignaling();
  await expect
    .poll(async () =>
      (await readEvents(remote.page)).some(
        ({ event, error }) => event === "error" && error?.type === "network",
      ),
    )
    .toBe(true);

  const plus = remote.page.getByRole("button", { name: "+" });
  await expect(plus).toBeEnabled();
  await plus.click();
  await expectRemoteCounters(masterPage, [remote], [1]);
  expect(await readErrors(remote.page)).toEqual([]);
});

test("a remote reconnects as soon as a slow signaling server answers", async ({
  context,
  demoMode,
}) => {
  const { masterPage } = await openMaster(context, demoMode);
  let heldPeerId: string | undefined;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const cutSignaling = await routeSignaling(context, (peerId) =>
    peerId === heldPeerId ? released : undefined,
  );
  const remote = await openRemote(context, masterPage);
  const countAttempts = async () =>
    (await readEvents(remote.page)).filter(
      ({ event }) => event === "remote.reconnecting",
    ).length;

  heldPeerId = remote.peerId;
  await cutSignaling(remote.peerId);
  await masterPage.reload();
  // The first attempt times out while its socket is still connecting.
  await expect.poll(countAttempts, { intervals: [50] }).toBe(2);
  release();

  await expectLatestEvents(remote.page, [
    { event: "remote.reconnect", payload: { id: remote.peerId } },
  ]);
  expect(await countAttempts()).toBe(2);
  await click(remote, "increment", 2);
  await expectRemoteCounters(masterPage, [remote], [2]);
});

for (const { when, leave, comeBack } of [
  {
    when: "shown again",
    leave: (page: Page) => setVisibility(page, "hidden"),
    comeBack: (page: Page) => setVisibility(page, "visible"),
  },
  {
    when: "back online",
    leave: (page: Page) => page.context().setOffline(true),
    comeBack: (page: Page) => page.context().setOffline(false),
  },
]) {
  test(`a remote ${when} during a reconnection starts over at once`, async ({
    context,
    demoMode,
  }) => {
    const { masterPage, masterPeerId } = await openMaster(context, demoMode);
    const masterUrl = masterPage.url();
    const remote = await openRemote(context, masterPage);
    /** The attempt numbers, oldest first. */
    const readAttempts = async () =>
      (await readEvents(remote.page))
        .filter(({ event }) => event === "remote.reconnecting")
        .map(({ payload }) => payload.attempt)
        .reverse();

    await leave(remote.page);
    await masterPage.goto("about:blank");
    await expect.poll(readAttempts, { intervals: [50] }).toEqual([1, 2, 3]);

    await comeBack(remote.page);
    // Left alone, the third attempt would have been followed by a fourth.
    await expect
      .poll(async () => (await readAttempts()).slice(0, 4))
      .toEqual([1, 2, 3, 1]);

    await masterPage.goto(masterUrl);
    await expectLatestEvents(remote.page, [
      { event: "remote.reconnect", payload: { id: remote.peerId } },
    ]);
    await expectStoredPeerId(
      { page: masterPage, peerId: masterPeerId },
      demoMode,
    );
    await click(remote, "increment", 2);
    await expectRemoteCounters(masterPage, [remote], [2]);
  });
}

test("a remote replaces a connection that does not come back", async ({
  context,
  demoMode,
  freezable,
}) => {
  const { masterPage } = await openMaster(freezable.context, demoMode);
  const remote = await openRemote(context, masterPage);

  // Chromium stays at ICE `disconnected`, so peerjs never closes the
  // connection: only `connectionState` reaches `failed`, about 10 s later.
  freezable.freeze();
  await expectLatestEvents(remote.page, [
    { event: "remote.interrupted", payload: { id: remote.peerId } },
  ]);
  await expectLatestEventSequence(remote.page, [
    "remote.reconnecting",
    "remote.disconnect",
    "remote.interrupted",
  ]);
  const plus = remote.page.getByRole("button", { name: "+" });
  await expect(plus).toBeDisabled();

  freezable.thaw();
  await expectLatestEventSequence(remote.page, [
    "remote.reconnect",
    "remote.reconnecting",
    "remote.disconnect",
    "remote.interrupted",
  ]);
  await expect(plus).toBeEnabled();
  await click(remote, "increment", 2);
  await expectRemoteCounters(masterPage, [remote], [2]);
});
