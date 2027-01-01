import { createApp, defineComponent, h, watchEffect } from "vue";
import {
  provideMaster,
  provideRemote,
  useMaster,
  useRemote,
} from "@webrtc-remote-control/vue";

import { init, logEvent, masterPeerId, wireButtons } from "./page";

const Master = defineComponent(() => {
  const { state } = useMaster();
  watchEffect((onCleanup) => {
    if (!state.value.ready) return;
    const { api } = state.value;
    const onConnect = ({ id }: { id: string }) =>
      logEvent(`remote.connect ${id}`);
    const onDisconnect = ({ id }: { id: string }) =>
      logEvent(`remote.disconnect ${id}`);
    api.on("remote.connect", onConnect);
    api.on("remote.disconnect", onDisconnect);
    onCleanup(() => {
      api.off("remote.connect", onConnect);
      api.off("remote.disconnect", onDisconnect);
    });
  });
  return () => h("p", state.value.ready ? "ready" : "not ready");
});

const Remote = defineComponent(() => {
  const { state } = useRemote();
  watchEffect((onCleanup) => {
    if (!state.value.ready) return;
    const { api } = state.value;
    const onDisconnect = () => logEvent("remote.disconnect");
    const onReconnect = () => logEvent("remote.reconnect");
    api.on("remote.disconnect", onDisconnect);
    api.on("remote.reconnect", onReconnect);
    onCleanup(() => {
      api.off("remote.disconnect", onDisconnect);
      api.off("remote.reconnect", onReconnect);
    });
  });
  return () => h("p", state.value.ready ? "ready" : "not ready");
});

const App = defineComponent(() => {
  if (masterPeerId) {
    provideRemote(init, { masterPeerId });
    return () => h(Remote);
  }
  provideMaster(init);
  return () => h(Master);
});

wireButtons(() => {
  const app = createApp(App);
  app.mount("#app");
  return () => app.unmount();
});
