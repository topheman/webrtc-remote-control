import type { LogEntry } from "../../shared/js/common";
import type { RemoteCounter } from "../../shared/js/counter.master.logic";

import "../../shared/js/components/console-display";
// import "../../shared/js/components/counter-display";
import "../../shared/js/components/errors-display";
import "../../shared/js/components/footer-display";
import "../../shared/js/components/qrcode-display";
import "../../shared/js/components/remotes-list";
import "../../shared/js/components/screen-notice";
// import "../../shared/js/components/twitter-button";

function makeRemotePeerUrl(peerId: string) {
  return `${
    window.location.origin +
    window.location.pathname
      .replace(/\/$/, "")
      .split("/")
      .slice(0, -1)
      .join("/")
  }/remote.html#${peerId}`;
}

export function render() {
  // create view based on <template> tag content
  const templateNode = document.importNode(
    document.querySelector("template")!.content,
    true,
  );
  const staticContent = document.querySelector(".static-content")!;
  const { content, ...view } = createView(templateNode, staticContent);
  document.querySelector("#content")!.innerHTML = "";
  document.querySelector("#content")!.appendChild(content);
  return view;
}

function createView(templateNode: DocumentFragment, staticContent: Element) {
  let peerId: string | null = null;
  const content = document.createElement("div");
  content.appendChild(templateNode);
  content.querySelector(".static-content-wrapper")!.appendChild(staticContent);
  const loader = content.querySelector(".initial-loading")!;
  const remotesList = content.querySelector("remotes-list")!;
  const errorsDisplay = content.querySelector("errors-display")!;
  // The compound selector puts this outside what `HTMLElementTagNameMap` can
  // resolve, so the element type is named explicitly - the `data` property
  // assigned below lives on the element, not on `Element`.
  const globalCounter = content.querySelector<
    HTMLElementTagNameMap["counter-display"]
  >("counter-display.global-counter")!;
  const qrcodeDisplay = content.querySelector("qrcode-display")!;
  const buttonOpenRemote = content.querySelector(".open-remote")!;
  const consoleDisplay = content.querySelector("console-display")!;
  const footerDisplay = content.querySelector("footer-display")!;
  footerDisplay.setAttribute("to", String(new Date().getFullYear()));
  return {
    content,
    showLoader(display: boolean) {
      if (display) {
        loader.classList.remove("hide");
      } else {
        loader.classList.add("hide");
      }
    },
    setPeerId(id: string | null) {
      peerId = id;
      if (peerId) {
        qrcodeDisplay.data = makeRemotePeerUrl(peerId);
        buttonOpenRemote.setAttribute("href", makeRemotePeerUrl(peerId));
        buttonOpenRemote.removeAttribute("disabled");
      } else {
        qrcodeDisplay.data = undefined;
        buttonOpenRemote.removeAttribute("href");
        buttonOpenRemote.setAttribute("disabled", "disabled");
      }
    },
    setRemotesList(data: RemoteCounter[]) {
      remotesList.data = data;
    },
    setGlobalCounter(count: number) {
      globalCounter.data = count;
    },
    setErrors(errors: string[]) {
      errorsDisplay.data = errors;
    },
    setConsoleDisplay(logs: LogEntry[]) {
      consoleDisplay.data = [...logs].reverse();
    },
  };
}
