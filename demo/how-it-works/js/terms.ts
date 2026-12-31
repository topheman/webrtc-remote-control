import type { Layer } from "./simulation";

/** What the bubble of a code word says. */
export interface Term {
  /** Whose word it is. */
  layer: Layer;
  about: string;
  /** Its documentation. */
  link: string;
}

const MDN = "https://developer.mozilla.org/en-US/docs/Web/API";
const README =
  "https://github.com/topheman/webrtc-remote-control/tree/master/packages/core";

/** The names of the apis found in the texts, by the way they are written. */
export const TERMS: Readonly<Record<string, Term>> = {
  RTCPeerConnection: {
    layer: "browser",
    about:
      "The direct link between two browsers. It finds a way through, and carries the data channels.",
    link: `${MDN}/RTCPeerConnection`,
  },
  RTCDataChannel: {
    layer: "browser",
    about: "The pipe for messages, inside the direct link.",
    link: `${MDN}/RTCDataChannel`,
  },
  datachannel: {
    layer: "browser",
    about: "Fired when the other side adds a data channel to the link.",
    link: `${MDN}/RTCPeerConnection/datachannel_event`,
  },
  open: {
    layer: "browser",
    about: "The data channel is ready: messages can go both ways.",
    link: `${MDN}/RTCDataChannel/open_event`,
  },
  close: {
    layer: "browser",
    about: "The data channel is closed. It never opens again: a new one must.",
    link: `${MDN}/RTCDataChannel/close_event`,
  },
  iceconnectionstatechange: {
    layer: "browser",
    about:
      "The browser keeps checking that the other side answers. Fired when the result changes.",
    link: `${MDN}/RTCPeerConnection/iceconnectionstatechange_event`,
  },
  'iceConnectionState: "disconnected"': {
    layer: "browser",
    about:
      "The checks on the direct link get no answer. It may come back by itself.",
    link: `${MDN}/RTCPeerConnection/iceConnectionState`,
  },
  'iceConnectionState: "connected"': {
    layer: "browser",
    about: "The checks on the direct link get answers.",
    link: `${MDN}/RTCPeerConnection/iceConnectionState`,
  },
  'connectionState: "failed"': {
    layer: "browser",
    about: "The browser finds no way to the other side any more.",
    link: `${MDN}/RTCPeerConnection/connectionState`,
  },
  online: {
    layer: "browser",
    about: "The device is back on a network, which may not reach the internet.",
    link: `${MDN}/Window/online_event`,
  },
  visibilitychange: {
    layer: "browser",
    about:
      "The page is hidden or shown again: a locked phone, another tab, another app.",
    link: `${MDN}/Document/visibilitychange_event`,
  },
  pagehide: {
    layer: "browser",
    about: "The visitor leaves the page: a closed tab, a reload, a link.",
    link: `${MDN}/Window/pagehide_event`,
  },
  sessionStorage: {
    layer: "browser",
    about: "The storage of one tab. It survives a reload.",
    link: `${MDN}/Window/sessionStorage`,
  },
  "bindConnection()": {
    layer: "library",
    about:
      "Starts the library on both sides. On the phone, it resolves once the link is open.",
    link: `${README}#usage`,
  },
  "remote.connect": {
    layer: "library",
    about: "On the screen: a phone is linked, and here is its id.",
    link: `${README}#master`,
  },
  "remote.interrupted": {
    layer: "library",
    about:
      "The other side stopped answering, but the link still exists. It may come back.",
    link: `${README}#when-the-other-side-stops-answering`,
  },
  "remote.resumed": {
    layer: "library",
    about: "The same link answers again: nothing had to be reconnected.",
    link: `${README}#when-the-other-side-stops-answering`,
  },
  "remote.disconnect": {
    layer: "library",
    about:
      "The link is closed. If the phone is still there, it opens a new one.",
    link: `${README}#when-the-other-side-stops-answering`,
  },
  "remote.reconnecting": {
    layer: "library",
    about:
      "On the phone, before each try. The wait grows: 1, 2, 4, then 8 seconds.",
    link: `${README}#telling-the-user-about-a-reconnection`,
  },
  "remote.reconnect": {
    layer: "library",
    about: "On the phone: it is back, through a new link, with the same id.",
    link: `${README}#telling-the-user-about-a-reconnection`,
  },
};

/** What the documentation of each layer is called. */
export const DOCS: Record<Layer, string> = {
  browser: "MDN",
  peerjs: "PeerJS docs",
  library: "README",
};
