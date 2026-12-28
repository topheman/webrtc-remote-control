/* eslint-disable no-console --
 * The console is this page's event stream: it has no `<console-display>`, and
 * `demo/e2e/accelerometer.fixtures.ts` reads the events back from there.
 **/
import { useEffect, useState } from "react";
import { useMaster } from "@webrtc-remote-control/react";
import type { WrcMasterEvents } from "@webrtc-remote-control/core/master";

import RemotesList from "./RemotesList";
import ErrorsDisplay from "../../shared/js/components/ErrorsDisplay";
import QrcodeDisplay from "../../shared/js/components/QrcodeDisplay";
import OpenRemote from "./OpenRemote";
import DirectLinkToSourceCode from "./DirectLinkToSource";

import { remotesListReducer } from "./master.logic";
import type { OrientationAction, RemoteOrientation } from "./master.logic";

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

export default function Master() {
  const [peerId, setPeerId] = useState<string | null>(null);
  // eslint-disable-next-line no-unused-vars
  const [remotesList, setRemotesList] = useState<RemoteOrientation[]>([]);
  const [errors, setErrors] = useState<string[] | null>(null);

  // `ready` is the discriminant of the union the hook returns, so it narrows
  // `api` and `peer` on its own - nothing below needs an assertion.
  const { ready, api, peer, humanizeError, isIgnorableError } = useMaster();

  const onRemoteConnect: WrcMasterEvents["remote.connect"] = ({ id }) => {
    console.log({ event: "remote.connect", payload: { id } });
    setRemotesList((remotes) => [
      ...remotes,
      { alpha: 0, beta: 0, gamma: 0, peerId: id },
    ]);
  };
  const onRemoteInterrupted: WrcMasterEvents["remote.interrupted"] = ({
    id,
  }) => {
    console.log({ event: "remote.interrupted", payload: { id } });
  };
  const onRemoteResumed: WrcMasterEvents["remote.resumed"] = ({ id }) => {
    console.log({ event: "remote.resumed", payload: { id } });
  };
  const onRemoteDisconnect: WrcMasterEvents["remote.disconnect"] = ({ id }) => {
    console.log({ event: "remote.disconnect", payload: { id } });
    setRemotesList((remotes) =>
      // eslint-disable-next-line no-shadow
      remotes.filter(({ peerId }) => peerId !== id),
    );
  };
  const onData: WrcMasterEvents["data"] = ({ id }, data) => {
    setRemotesList((remotes) => {
      const state = remotesListReducer(remotes, {
        data: data as OrientationAction,
        id,
      });
      return state;
    });
  };
  const onPeerError = (error: Error) => {
    console.error({ event: "error", error });
    if (isIgnorableError(error)) {
      return;
    }
    setPeerId(null);
    setErrors([humanizeError(error)]);
  };

  useEffect(() => {
    if (peer) {
      peer.on("error", onPeerError);
    }
    return () => {
      if (peer) {
        peer.off("error", onPeerError);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peer]);

  useEffect(() => {
    if (ready) {
      setPeerId(peer.id);
      console.log({
        event: "open",
        comment: "Master connected",
        payload: { id: peer.id },
      });
      api.on("remote.connect", onRemoteConnect);
      api.on("remote.interrupted", onRemoteInterrupted);
      api.on("remote.resumed", onRemoteResumed);
      api.on("remote.disconnect", onRemoteDisconnect);
      api.on("data", onData);
    }
    return () => {
      console.log("Master.tsx.cleanup");
      if (ready) {
        api.off("remote.connect", onRemoteConnect);
        api.off("remote.interrupted", onRemoteInterrupted);
        api.off("remote.resumed", onRemoteResumed);
        api.off("remote.disconnect", onRemoteDisconnect);
        api.off("data", onData);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return (
    <>
      <ErrorsDisplay data={errors} />
      {peerId ? <QrcodeDisplay data={makeRemotePeerUrl(peerId)} /> : null}
      <OpenRemote peerId={peerId} />
      <RemotesList list={remotesList} />
      <DirectLinkToSourceCode mode="master" />
    </>
  );
}
