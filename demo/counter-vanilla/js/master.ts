import prepare, { prepareUtils } from "@webrtc-remote-control/core/master";

import { Peer, getPeerjsConfig } from "../../shared/js/common-peerjs";
import { makeLogger } from "../../shared/js/common";
import "../../shared/js/animate"; // todo
import {
  persistCountersToStorage,
  getCountersFromStorage,
} from "../../shared/js/counter.master.persistance";
import {
  counterReducer,
  globalCount,
  markInterrupted,
} from "../../shared/js/counter.master.logic";
import type {
  CounterAction,
  RemoteCounter,
} from "../../shared/js/counter.master.logic";
import { render } from "./master.view";

async function init() {
  const { bindConnection, getPeerId, humanizeError } = prepare(
    prepareUtils({
      sessionStorageKey: "webrtc-remote-control-peer-id-vanilla",
    }),
  );

  const {
    showLoader,
    setPeerId,
    setRemotesList,
    setGlobalCounter,
    setErrors,
    setConsoleDisplay,
  } = render();

  let counters: RemoteCounter[] = [];

  const logger = makeLogger({ onLog: setConsoleDisplay });

  // create your own PeerJS connection
  const peer = new Peer(
    // `getPeerId` returns undefined on a first visit, which is how peerjs
    // spells "generate one for me".
    getPeerId(),
    // line bellow is optional - you can rely on the signaling server exposed by peerjs
    getPeerjsConfig(),
  );
  peer.on("open", (peerId) => {
    setPeerId(peerId);
    showLoader(false);
    logger.log({
      event: "open",
      comment: "Master connected",
      payload: { id: peerId },
    });
  });
  peer.on("error", (error) => {
    setPeerId(null);
    showLoader(false);
    logger.error({ event: "error", error });
    setErrors([humanizeError(error)]);
  });
  peer.on("disconnected", (id) => {
    setPeerId(null);
    showLoader(false);
    logger.error({ event: "disconnected", id });
  });

  // bind webrtc-remote-control to `peer`
  const wrcMaster = await bindConnection(peer);
  wrcMaster.on("remote.connect", ({ id }) => {
    const countersFromStorage = getCountersFromStorage();
    logger.log({ event: "remote.connect", payload: { id } });
    counters = [
      ...counters,
      { counter: countersFromStorage?.[id] ?? 0, peerId: id },
    ];
    setRemotesList(counters);
  });
  wrcMaster.on("remote.interrupted", ({ id }) => {
    logger.log({ event: "remote.interrupted", payload: { id } });
    counters = markInterrupted(counters, id, true);
    setRemotesList(counters);
  });
  wrcMaster.on("remote.resumed", ({ id }) => {
    logger.log({ event: "remote.resumed", payload: { id } });
    counters = markInterrupted(counters, id, false);
    setRemotesList(counters);
  });
  wrcMaster.on("remote.disconnect", ({ id }) => {
    logger.log({ event: "remote.disconnect", payload: { id } });
    counters = counters.filter(({ peerId }) => peerId !== id);
    setRemotesList(counters);
  });
  wrcMaster.on("data", ({ id }, data) => {
    logger.log({ event: "data", data, id });
    // Anything a remote sends arrives as `unknown`; the counter demos only ever
    // send the three actions in `CounterAction`, and the reducer ignores the
    // rest.
    counters = counterReducer(counters, { data: data as CounterAction, id });
    setRemotesList(counters);
    persistCountersToStorage(counters);
    setGlobalCounter(globalCount(counters));
  });

  // bind "ping" buttons
  document.querySelector("remotes-list")!.addEventListener("pingAll", () => {
    wrcMaster.sendAll({
      type: "PING",
      date: new Date(),
    });
  });
  document.querySelector("remotes-list")!.addEventListener("ping", (e) => {
    wrcMaster.sendTo(e.detail.id!, {
      type: "PING",
      date: new Date(),
    });
  });
}
void init();
