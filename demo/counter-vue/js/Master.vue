<template>
  <div>
    <errors-display :data="errors"></errors-display>
    <qrcode-display
      width="160"
      height="160"
      :data="makeRemotePeerUrl(peerId)"
      v-if="peerId"
    ></qrcode-display>
    <OpenRemote :peerId="peerId" />
    <p>
      Global counter:
      <counter-display
        class="global-counter"
        :data="globalCount(remotesList)"
      />
    </p>
    <remotes-list :data="remotesList"></remotes-list>
    <console-display :data="reversedLogs" />
    <DirectLinkToSource mode="master" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { useMaster } from "@webrtc-remote-control/vue";
import type { WrcMasterEvents } from "@webrtc-remote-control/core/master";

import "../../shared/js/components/errors-display";
import "../../shared/js/components/qrcode-display";
import "../../shared/js/components/counter-display";
import "../../shared/js/components/remotes-list";
import "../../shared/js/components/console-display";

import OpenRemote from "./OpenRemote.vue";
import DirectLinkToSource from "./DirectLinkToSource.vue";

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
import { useLogger } from "./common";

function makeRemotePeerUrl(peerId: string) {
  return `${
    window.location.origin +
    window.location.pathname
      .replace(/\/$/, "")
      .split("/")
      .slice(0, -1)
      .join("/")
  }/index.html#${peerId}`;
}

const { logs, logger } = useLogger();
const peerId = ref<string | null>(null);
const remotesList = ref<RemoteCounter[]>([]);
const errors = ref<string[] | null>(null);
const reversedLogs = computed(() => [...logs.value].reverse());

// `humanizeError` and `isIgnorableError` are plain functions: they are built
// with the connection and never change, so only the part that does is a ref.
// `state.value.ready` is the discriminant of that ref's union, so reading it
// narrows `api` and `peer` on the same value - nothing below needs an
// assertion.
const { state, humanizeError, isIgnorableError } = useMaster();

const onRemoteConnect: WrcMasterEvents["remote.connect"] = ({ id }) => {
  const countersFromStorage = getCountersFromStorage();
  logger.log({ event: "remote.connect", payload: { id } });
  remotesList.value = [
    ...remotesList.value,
    {
      counter: countersFromStorage?.[id] ?? 0,
      peerId: id,
    },
  ];
};
const onRemoteInterrupted: WrcMasterEvents["remote.interrupted"] = ({ id }) => {
  logger.log({ event: "remote.interrupted", payload: { id } });
  remotesList.value = markInterrupted(remotesList.value, id, true);
};
const onRemoteResumed: WrcMasterEvents["remote.resumed"] = ({ id }) => {
  logger.log({ event: "remote.resumed", payload: { id } });
  remotesList.value = markInterrupted(remotesList.value, id, false);
};
const onRemoteDisconnect: WrcMasterEvents["remote.disconnect"] = ({ id }) => {
  logger.log({ event: "remote.disconnect", payload: { id } });
  // eslint-disable-next-line no-shadow
  remotesList.value = remotesList.value.filter(({ peerId }) => peerId !== id);
};
const onData: WrcMasterEvents["data"] = ({ id }, data) => {
  logger.log({ event: "data", data, id });
  const newRemotesListValue = counterReducer(remotesList.value, {
    data: data as CounterAction,
    id,
  });
  persistCountersToStorage(newRemotesListValue);
  remotesList.value = newRemotesListValue;
};
const onPeerError = (error: Error) => {
  logger.error({ event: "error", error });
  if (isIgnorableError(error)) {
    return;
  }
  peerId.value = null;
  errors.value = [humanizeError(error)];
};

watch(
  () => state.value.peer,
  (currentPeer, _, onCleanup) => {
    if (currentPeer) {
      currentPeer.on("error", onPeerError);
      onCleanup(() => {
        currentPeer.off("error", onPeerError);
      });
    }
  },
  { immediate: true },
);

watch(state, (current, _, onCleanup) => {
  // One branch for the whole body: `current` is the union, so this is where
  // both `api` and `peer` become known to be there.
  if (!current.ready) {
    return;
  }
  const { api, peer } = current;
  peerId.value = peer.id;
  logger.log({
    event: "open",
    comment: "Master connected",
    payload: { id: peer.id },
  });
  api.on("remote.connect", onRemoteConnect);
  api.on("remote.interrupted", onRemoteInterrupted);
  api.on("remote.resumed", onRemoteResumed);
  api.on("remote.disconnect", onRemoteDisconnect);
  api.on("data", onData);
  onCleanup(() => {
    // eslint-disable-next-line no-console -- traces the teardown on purpose
    console.log("Master.vue.cleanup");
    api.off("remote.connect", onRemoteConnect);
    api.off("remote.interrupted", onRemoteInterrupted);
    api.off("remote.resumed", onRemoteResumed);
    api.off("remote.disconnect", onRemoteDisconnect);
    api.off("data", onData);
  });
});

// manage `ping` / `ping all` buttons

const onPingAll = () => {
  const current = state.value;
  if (current.ready) {
    current.api.sendAll({
      type: "PING",
      date: new Date(),
    });
  }
};
const onPing = ({ detail: { id } }: HTMLElementEventMap["ping"]) => {
  const current = state.value;
  if (current.ready) {
    current.api.sendTo(id!, {
      type: "PING",
      date: new Date(),
    });
  }
};

onMounted(() => {
  document
    .querySelector("remotes-list")!
    .addEventListener("pingAll", onPingAll);
  document.querySelector("remotes-list")!.addEventListener("ping", onPing);
});

// cleanup
onUnmounted(() => {
  document
    .querySelector("remotes-list")!
    .removeEventListener("pingAll", onPingAll);
  document.querySelector("remotes-list")!.removeEventListener("ping", onPing);
});
</script>
