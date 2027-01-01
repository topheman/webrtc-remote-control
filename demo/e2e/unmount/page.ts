import type { GetPeerIdType } from "@webrtc-remote-control/core";

import { Peer, getPeerjsConfig } from "../../shared/js/common-peerjs";

/** The id of the master to join, empty when the page is the master. */
export const masterPeerId = window.location.hash.slice(1);

/** Adds a line to the page's list, which outlives the mounted application. */
export function logEvent(event: string): void {
  const item = document.createElement("li");
  item.textContent = event;
  document.querySelector("ul")!.append(item);
}

/** The `init` of every provider: a new peer that logs the id it opens with. */
export function init({ getPeerId }: { getPeerId: GetPeerIdType }) {
  const peer = new Peer(getPeerId(), getPeerjsConfig());
  peer.on("open", (id) => logEvent(`open ${id}`));
  return peer;
}

/** Wires the page's two buttons. `mount` returns what unmounts. */
export function wireButtons(mount: () => () => void): void {
  let unmount = () => {};
  const [mountButton, unmountButton] = document.querySelectorAll("button");
  mountButton!.addEventListener("click", () => {
    unmount = mount();
  });
  unmountButton!.addEventListener("click", () => unmount());
}
