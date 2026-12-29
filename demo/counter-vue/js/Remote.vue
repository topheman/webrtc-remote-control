<template>
  <div>
    <errors-display :data="errors"></errors-display>
    <RemoteCountControl
      :onIncrement="onIncrement"
      :onDecrement="onDecrement"
      :disabled="!connected"
    />
    <RemoteNameControl
      :onChangeName="onChangeName"
      :name="name"
      :onConfirmName="onConfirmName"
      :disabled="!connected"
    />
    <p>
      Check the counter updating in real-time on the original page, thanks to
      WebRTC.
    </p>
    <console-display :data="reversedLogs" />
    <DirectLinkToSource mode="remote" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useSessionStorage } from "@vueuse/core";
import { useRemote } from "@webrtc-remote-control/vue";
import type { WrcRemoteEvents } from "@webrtc-remote-control/core/remote";

import "../../shared/js/components/errors-display";
import "../../shared/js/components/console-display";

import RemoteCountControl from "./RemoteCountControl.vue";
import RemoteNameControl from "./RemoteNameControl.vue";
import DirectLinkToSource from "./DirectLinkToSource.vue";

import { useLogger } from "./common";

const { logs, logger } = useLogger();
const connected = ref(false);
const name = useSessionStorage("remote-name", "");
const errors = ref<string[] | null>(null);
const reversedLogs = computed(() => [...logs.value].reverse());

// see the note in `Master.vue` about `state` narrowing `api` and `peer`
const { state, humanizeError, isIgnorableError, reconnectNotice } = useRemote();

const onRemoteInterrupted: WrcRemoteEvents["remote.interrupted"] = (
  payload,
) => {
  logger.log({ event: "remote.interrupted", payload });
};
const onRemoteResumed: WrcRemoteEvents["remote.resumed"] = (payload) => {
  logger.log({ event: "remote.resumed", payload });
};
const onRemoteDisconnect: WrcRemoteEvents["remote.disconnect"] = (payload) => {
  logger.log({ event: "remote.disconnect", payload });
  connected.value = false;
};
const onRemoteReconnecting: WrcRemoteEvents["remote.reconnecting"] = (
  payload,
) => {
  logger.log({ event: "remote.reconnecting", payload });
  errors.value = [reconnectNotice(payload)];
};
const onRemoteReconnect: WrcRemoteEvents["remote.reconnect"] = (payload) => {
  logger.log({ event: "remote.reconnect", payload });
  connected.value = true;
  errors.value = null;
  // This callback outlives the branch that registered it, so it reads `state`
  // again rather than closing over an api that was narrowed back then.
  const current = state.value;
  if (current.ready && name.value) {
    current.api.send({ type: "REMOTE_SET_NAME", name: name.value });
  }
};
const onPeerError = (error: Error) => {
  logger.error({ event: "error", error });
  // Only logged: core is already retrying, or only the signaling server is
  // lost and the connection to the master still works.
  if (isIgnorableError(error)) {
    return;
  }
  connected.value = false;
  errors.value = [humanizeError(error)];
};
const onData: WrcRemoteEvents["data"] = (_, data) => {
  logger.log({ event: "data", data });
  if ((data as { type?: string }).type === "PING") {
    window?.frameworkIconPlay();
  }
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
  if (!current.ready) {
    return;
  }
  const { api, peer } = current;
  connected.value = true;
  errors.value = null;
  logger.log({
    event: "open",
    comment: "Remote connected",
    payload: { id: peer.id },
  });
  api.on("remote.interrupted", onRemoteInterrupted);
  api.on("remote.resumed", onRemoteResumed);
  api.on("remote.disconnect", onRemoteDisconnect);
  api.on("remote.reconnecting", onRemoteReconnecting);
  api.on("remote.reconnect", onRemoteReconnect);
  api.on("data", onData);
  if (name.value) {
    api.send({ type: "REMOTE_SET_NAME", name: name.value });
  }
  onCleanup(() => {
    // eslint-disable-next-line no-console -- traces the teardown on purpose
    console.log("Remote.vue.cleanup");
    api.off("remote.interrupted", onRemoteInterrupted);
    api.off("remote.resumed", onRemoteResumed);
    api.off("remote.disconnect", onRemoteDisconnect);
    api.off("remote.reconnecting", onRemoteReconnecting);
    api.off("remote.reconnect", onRemoteReconnect);
    api.off("data", onData);
  });
});

const onIncrement = () => {
  const current = state.value;
  if (current.ready) {
    current.api.send({ type: "COUNTER_INCREMENT" });
  }
};
const onDecrement = () => {
  const current = state.value;
  if (current.ready) {
    current.api.send({ type: "COUNTER_DECREMENT" });
  }
};
const onChangeName = (value: string) => {
  name.value = value;
};
const onConfirmName = () => {
  const current = state.value;
  if (current.ready) {
    current.api.send({ type: "REMOTE_SET_NAME", name: name.value });
  }
};
</script>
