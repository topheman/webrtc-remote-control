import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  MasterProvider,
  RemoteProvider,
  useMaster,
  useRemote,
} from "@webrtc-remote-control/react";

import { init, logEvent, masterPeerId, wireButtons } from "./page";

function Master() {
  const { ready, api } = useMaster();
  useEffect(() => {
    if (!ready) return undefined;
    const onConnect = ({ id }: { id: string }) =>
      logEvent(`remote.connect ${id}`);
    const onDisconnect = ({ id }: { id: string }) =>
      logEvent(`remote.disconnect ${id}`);
    api.on("remote.connect", onConnect);
    api.on("remote.disconnect", onDisconnect);
    return () => {
      api.off("remote.connect", onConnect);
      api.off("remote.disconnect", onDisconnect);
    };
  }, [ready, api]);
  return <p>{ready ? "ready" : "not ready"}</p>;
}

function Remote() {
  const { ready, api } = useRemote();
  useEffect(() => {
    if (!ready) return undefined;
    const onDisconnect = () => logEvent("remote.disconnect");
    const onReconnect = () => logEvent("remote.reconnect");
    api.on("remote.disconnect", onDisconnect);
    api.on("remote.reconnect", onReconnect);
    return () => {
      api.off("remote.disconnect", onDisconnect);
      api.off("remote.reconnect", onReconnect);
    };
  }, [ready, api]);
  return <p>{ready ? "ready" : "not ready"}</p>;
}

const app = masterPeerId ? (
  <RemoteProvider init={init} masterPeerId={masterPeerId}>
    <Remote />
  </RemoteProvider>
) : (
  <MasterProvider init={init}>
    <Master />
  </MasterProvider>
);

const strict = new URLSearchParams(window.location.search).has("strict");

wireButtons(() => {
  const root = createRoot(document.querySelector("#app")!);
  root.render(strict ? <StrictMode>{app}</StrictMode> : app);
  return () => root.unmount();
});
