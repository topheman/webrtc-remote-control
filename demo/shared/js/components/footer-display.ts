import "./twitter-button";

/** Footer of every page: the author, and a post button about the library unless `share-text` and `share-url` say otherwise. */
class FooterDisplay extends HTMLElement {
  declare readonly shadowRoot: ShadowRoot;

  #isRendered = false;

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
  }

  connectedCallback() {
    this.#isRendered = true;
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
    // Each render loads the post button: the first one waits for every attribute.
    if (this.#isRendered && oldVal !== newVal) {
      this.render();
    }
  }

  render() {
    const from = Number(this.getAttribute("from")) || 2019;
    const to = Number(this.getAttribute("to")) || 2019;
    const fromTo = from === to ? from : `${from}-${to}`;
    const template = document.createElement("template");
    template.innerHTML = `
<p>
    ©${fromTo} - <a href="http://labs.topheman.com/">labs.topheman.com</a> - Christophe Rosset
</p>
<p>
    <twitter-button via="topheman"></twitter-button>
</p>
    `;
    const button = template.content.querySelector("twitter-button")!;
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
    this.shadowRoot.querySelector("footer")!.replaceChildren(template.content);
  }
}

customElements.define("footer-display", FooterDisplay);

declare global {
  interface HTMLElementTagNameMap {
    "footer-display": FooterDisplay;
  }
}
