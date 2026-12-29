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
    logger.log({
      event: "open",
      comment: "Remote connected",
      payload: { id: peerId },
    });
  });
  peer.on("error", (error) => {
    showLoader(false);
    logger.error({ event: "error", error });
    // Only logged: core is already retrying, or only the signaling server is
    // lost and the connection to the master still works.
    if (isIgnorableError(error)) {
      return;
    }
    setConnected(false);
    setErrors([humanizeError(error)]);
  });
  // Only the signaling server is lost here, not the connection to the master.
  peer.on("disconnected", (id) => {
    showLoader(false);
    logger.error({ event: "disconnected", id });
  });

  // bind webrtc-remote-control to `peer`
  const wrcRemote = await bindConnection(peer, masterPeerId);
  setConnected(true);
  setErrors([]);
  wrcRemote.on("remote.interrupted", (payload) => {
    logger.log({ event: "remote.interrupted", payload });
  });
  wrcRemote.on("remote.resumed", (payload) => {
    logger.log({ event: "remote.resumed", payload });
  });
  wrcRemote.on("remote.disconnect", (payload) => {
    logger.log({ event: "remote.disconnect", payload });
    setConnected(false);
  });
  wrcRemote.on("remote.reconnecting", (payload) => {
    logger.log({ event: "remote.reconnecting", payload });
    setErrors([reconnectNotice(payload)]);
  });
  wrcRemote.on("remote.reconnect", (payload) => {
    logger.log({ event: "remote.reconnect", payload });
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
