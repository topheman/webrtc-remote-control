import prepare, { prepareUtils } from "@webrtc-remote-control/core/remote";
import type { WrcRemote } from "@webrtc-remote-control/core/remote";

import { Peer, getPeerjsConfig } from "../../shared/js/common-peerjs";
import { makeLogger } from "../../shared/js/common";
import "../../shared/js/animate"; // todo
import { render } from "./remote.view";

declare global {
  interface Window {
    // The end-to-end suite reaches for this to drive the remote from the page.
    wrcRemote: WrcRemote;
  }
}

const REMOTE_NAME_LOCAL_STORAGE_KEY = "remote-name";

export function getRemoteNameFromSessionStorage(): string {
  return sessionStorage.getItem(REMOTE_NAME_LOCAL_STORAGE_KEY) ?? "";
}

export function setRemoteNameToSessionStorage(remoteName: string): void {
  sessionStorage.setItem(REMOTE_NAME_LOCAL_STORAGE_KEY, remoteName);
}

async function init() {
  const utils = prepareUtils({
    sessionStorageKey: "webrtc-remote-control-peer-id-vanilla",
  });
  const { reconnectNotice } = utils;
  const { bindConnection, getPeerId, humanizeError, isIgnorableError } =
    prepare(utils);

  const initialName = getRemoteNameFromSessionStorage();
  const { showLoader, setConnected, setEvents, setConsoleDisplay, setErrors } =
    render({
      initialName,
    });

  const logger = makeLogger({ onLog: setConsoleDisplay });

  const masterPeerId = window.location.hash.replace(/^#/, "");

  // create your own PeerJS connection
  const peer = new Peer(
    // see the note in `master.ts` - an undefined id means "generate one"
    getPeerId(),
    // line bellow is optional - you can rely on the signaling server exposed by peerjs
    getPeerjsConfig(),
  );
  peer.on("open", (peerId) => {
    showLoader(false);
    setConnected(true);
    logger.log({
      event: "open",
      comment: "Remote connected",
      payload: { id: peerId },
    });
  });
  peer.on("error", (error) => {
    showLoader(false);
    setConnected(false);
    logger.error({ event: "error", error });
    // The errors core's own retry loop provokes are not worth showing: mid
    // recovery `humanizeError` would advise reloading, which is the one thing
    // the user should not do. Core knows whether it is retrying, so it answers
    // rather than every page tracking it.
    if (isIgnorableError(error)) {
      return;
    }
    setErrors([humanizeError(error)]);
  });
  peer.on("disconnected", (id) => {
    showLoader(false);
    setConnected(false);
    logger.error({ event: "disconnected", id });
  });

  // bind webrtc-remote-control to `peer`
  const wrcRemote = await bindConnection(peer, masterPeerId);
  wrcRemote.on("remote.interrupted", (payload) => {
    logger.log({ event: "remote.interrupted", payload });
  });
  wrcRemote.on("remote.resumed", (payload) => {
    logger.log({ event: "remote.resumed", payload });
  });
  wrcRemote.on("remote.disconnect", (payload) => {
    logger.log({ event: "remote.disconnect", payload });
  });
  wrcRemote.on("remote.reconnecting", (payload) => {
    logger.log({ event: "remote.reconnecting", payload });
    setErrors([reconnectNotice(payload)]);
  });
  wrcRemote.on("remote.reconnect", (payload) => {
    logger.log({ event: "remote.reconnect", payload });
    // The `peer-unavailable` that a reconnection attempt loses its race to left
    // the controls disabled and the error on screen. Now that the retry loop
    // gets far enough to come back, that state has to be cleared - otherwise a
    // reconnected remote looks exactly like a dead one.
    setConnected(true);
    setErrors([]);
    if (initialName) {
      wrcRemote.send({ type: "REMOTE_SET_NAME", name: initialName });
    }
  });
  wrcRemote.on("data", (_, data) => {
    logger.log({ event: "data", data });
    if ((data as { type?: string }).type === "PING") {
      window.frameworkIconPlay();
    }
  });
  if (initialName) {
    wrcRemote.send({ type: "REMOTE_SET_NAME", name: initialName });
  }
  window.wrcRemote = wrcRemote;
  setEvents({
    onClickPlus() {
      wrcRemote.send({ type: "COUNTER_INCREMENT" });
    },
    onClickMinus() {
      wrcRemote.send({ type: "COUNTER_DECREMENT" });
    },
    onUpdateName(name) {
      wrcRemote.send({ type: "REMOTE_SET_NAME", name });
      setRemoteNameToSessionStorage(name);
    },
  });
}
void init();
