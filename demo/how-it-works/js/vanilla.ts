import type { MasterEvent, Native, RemoteEvent } from "./simulation";

/** What the browser fires without any library, for each event of this one. */
export const VANILLA: {
  name: MasterEvent | RemoteEvent | "bindConnection()";
  natives: Native[];
  /** What the browser alone gives, in the words of its api. */
  text: string;
}[] = [
  {
    name: "remote.connect",
    natives: ["RTCDataChannel open"],
    text: "`datachannel` on the `RTCPeerConnection`, then `open` on the `RTCDataChannel`.",
  },
  {
    name: "bindConnection()",
    natives: ["RTCDataChannel open"],
    text: "`open` on the `RTCDataChannel`.",
  },
  {
    name: "remote.interrupted",
    natives: ["ICE disconnected"],
    text: '`iceconnectionstatechange`, with `iceConnectionState: "disconnected"`.',
  },
  {
    name: "remote.resumed",
    natives: ["ICE connected"],
    text: '`iceconnectionstatechange`, back to `iceConnectionState: "connected"`.',
  },
  {
    name: "remote.disconnect",
    natives: ["RTCDataChannel close", "connection failed", "library only"],
    text: '`close` on the `RTCDataChannel`, or `connectionState: "failed"`. Or nothing at all: the library also closes a link that stays silent after a long sleep, or that a newer one replaces.',
  },
  {
    name: "remote.reconnecting",
    natives: ["library only", "window online", "visibilitychange"],
    text: "None: WebRTC never reconnects a closed link. The library retries with a timer, or at once on `online` and `visibilitychange`.",
  },
  {
    name: "remote.reconnect",
    natives: ["RTCDataChannel open"],
    text: "`open`, on a brand new `RTCDataChannel`. Nothing says it is the same phone: the library keeps its id.",
  },
];
