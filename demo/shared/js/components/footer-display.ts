import "./twitter-button";

/** Footer of every page: the author, and a post button about the library unless `share-text` and `share-url` say otherwise. */
class FooterDisplay extends HTMLElement {
  declare readonly shadowRoot: ShadowRoot;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    const footer = document.createElement("footer");
    style.textContent = `
footer {
  text-align: center;
  font-size: 85%;
  opacity: 0.8;
}
p {
  line-height: 1.5rem;
}
a {
  color: #900000;
}
    `;
    shadow.appendChild(style);
    shadow.appendChild(footer);
    this.render();
  }

  static get observedAttributes() {
    return ["from", "to", "share-text", "share-url"];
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

  render() {
    const from = Number(this.getAttribute("from")) || 2019;
    const to = Number(this.getAttribute("to")) || 2019;
    const fromTo = from === to ? from : `${from}-${to}`;
    this.shadowRoot.querySelector("footer")!.innerHTML = `
<p>
    ©${fromTo} - <a href="http://labs.topheman.com/">labs.topheman.com</a> - Christophe Rosset
</p>
<p>
    <twitter-button via="topheman"></twitter-button>
</p>
    `;
    const button = this.shadowRoot.querySelector("twitter-button")!;
    button.setAttribute(
      "text",
      this.getAttribute("share-text") ??
        "A wrapper around #PeerJS to make #WebRTC datachannels easy",
    );
    button.setAttribute(
      "url",
      this.getAttribute("share-url") ??
        "https://github.com/topheman/webrtc-remote-control",
    );
  }
}

customElements.define("footer-display", FooterDisplay);

declare global {
  interface HTMLElementTagNameMap {
    "footer-display": FooterDisplay;
  }
}
