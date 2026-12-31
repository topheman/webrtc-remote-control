/** Set for the tab once the visitor chose to use the device as the screen, in any demo. */
const STORAGE_KEY = "webrtc-remote-control-screen-notice-closed";

// Storage can be blocked: the notice then comes back on each load.
function wasClosed() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function rememberClosed() {
  try {
    sessionStorage.setItem(STORAGE_KEY, "true");
  } catch {
    // Nothing to do.
  }
}

/** Dialog of the master pages, open on a device without a mouse or trackpad: the page is the screen, and its remote is another device. */
class ScreenNotice extends HTMLElement {
  declare readonly shadowRoot: ShadowRoot;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    shadow.innerHTML = `
<style>
dialog {
  box-sizing: border-box;
  width: min(420px, calc(100vw - 32px));
  padding: 20px;
  border: 0;
  border-radius: 12px;
  color: #2b2024;
  font-size: 16px;
  line-height: 1.45;
}
dialog::backdrop {
  background: rgb(43 32 36 / 60%);
}
h2 {
  margin: 0;
  font-size: 22px;
}
h2, a {
  color: #900000;
}
p {
  margin: 12px 0;
}
p:last-child {
  margin-bottom: 0;
}
button {
  -webkit-appearance: none;
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid #900000;
  border-radius: 8px;
  background: #fff;
  color: #900000;
  font: inherit;
  cursor: pointer;
}
button.main {
  background: #900000;
  color: #fff;
  font-weight: bold;
}
:is(a, button):focus-visible {
  outline: 3px solid #f0a35e;
  outline-offset: 2px;
}
.status {
  overflow-wrap: anywhere;
  text-align: center;
}
.status:empty {
  margin: 0;
}
</style>
<dialog aria-labelledby="title">
  <h2 id="title">This device is the screen</h2>
  <p>
    This demo uses two devices: one is the screen, the other is its remote.
    This page is the screen: scan its QR code with another phone to control it.
  </p>
  <button type="button" class="main">Use this device as the screen</button>
  <p>
    Prefer another screen? Open this page on a computer, a tablet or another
    phone, then scan the QR code with this one.
  </p>
  <button type="button" class="send">Send the link to another device</button>
  <p class="status" role="status"></p>
  <p>Only one device? <a href="/how-it-works/">See how it works</a></p>
</dialog>
    `;
    const dialog = shadow.querySelector("dialog")!;
    // Escape and Android's back gesture close it too.
    dialog.addEventListener("close", rememberClosed);
    shadow.querySelector(".main")!.addEventListener("click", () => {
      // `close` fires later, and a reload can come first.
      rememberClosed();
      dialog.close();
    });
    const send = shadow.querySelector(".send")!;
    if (!("share" in navigator)) {
      send.textContent = "Copy the link";
    }
    send.addEventListener("click", () => void this.#sendLink());
  }

  connectedCallback() {
    if (!matchMedia("(any-pointer: fine)").matches && !wasClosed()) {
      this.shadowRoot.querySelector("dialog")!.showModal();
    }
  }

  /** Opens the share sheet, or copies the link without one, or shows it when it cannot be copied. */
  async #sendLink() {
    const status = this.shadowRoot.querySelector(".status")!;
    const url = window.location.origin + window.location.pathname;
    status.textContent = "";
    if ("share" in navigator) {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = "Link copied";
    } catch {
      status.textContent = url;
    }
  }
}

customElements.define("screen-notice", ScreenNotice);

declare global {
  interface HTMLElementTagNameMap {
    "screen-notice": ScreenNotice;
  }
}
