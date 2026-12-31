import { renderSVG } from "uqr";

class QRCodeDisplay extends HTMLElement {
  declare readonly shadowRoot: ShadowRoot;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.render();
  }

  static get observedAttributes() {
    return ["data", "width", "height", "wrap-anchor"];
  }

  attributeChangedCallback(
    attrName: string,
    oldVal: string | null,
    newVal: string | null,
  ) {
    if (oldVal !== newVal) {
      this.render();
    }
  }

  // The url is a primitive, so it is reachable both ways - attribute for
  // markup, property for JavaScript - and the setter reflects to the attribute
  // that `render` reads. Before this existed react had only the attribute to
  // write to, which is how a `JSON.stringify` at the call site ended up
  // encoding a quoted url into the QR code. `width`, `height` and `wrap-anchor`
  // stay attribute-only on purpose: nothing sets them from JavaScript, and an
  // accessor no call site uses is the dead code this element just lost.
  get data(): string | null {
    return this.getAttribute("data");
  }

  set data(newVal: string | null | undefined) {
    if (newVal === null || newVal === undefined) {
      this.removeAttribute("data");
    } else {
      this.setAttribute("data", newVal);
    }
  }

  render() {
    const data = this.getAttribute("data");
    let wrapAnchor = false;
    try {
      wrapAnchor = JSON.parse(
        this.getAttribute("wrap-anchor") as string,
      ) as boolean;
    } catch {
      console.warn(
        "Wrong `wrap-anchor` attribute passed to `qrcode-display` (only accepts `true` or `false`)",
      );
      wrapAnchor = false;
    }
    if (data) {
      const svg = renderSVG(data, {
        ecc: "H",
        border: 0,
        blackColor: "#900000",
      });
      const img = document.createElement("img");
      img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      // The SVG has no size of its own, only a `viewBox`.
      img.width = parseInt(this.getAttribute("width") as string) || 200;
      img.height = parseInt(this.getAttribute("height") as string) || 200;
      img.style.display = "block";
      img.title = data;
      if (wrapAnchor) {
        const a = document.createElement("a");
        a.href = data;
        a.title = data;
        a.appendChild(img);
        this.shadowRoot.replaceChildren(a);
      } else {
        this.shadowRoot.replaceChildren(img);
      }
    }
  }
}

customElements.define("qrcode-display", QRCodeDisplay);

declare global {
  interface HTMLElementTagNameMap {
    "qrcode-display": QRCodeDisplay;
  }
}
