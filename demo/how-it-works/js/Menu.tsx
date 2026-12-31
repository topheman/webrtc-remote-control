import "../../shared/js/components/footer-display";
import QrcodeDisplay from "../../shared/js/components/QrcodeDisplay";
import type { Game } from "./game";
import LevelChoice from "./LevelChoice";
import { FREE_PLAY, STORIES, WEBRTC_STORIES } from "./stories";
import type { Story } from "./stories";
import { VANILLA } from "./vanilla";
import WithCode, { LAYER_NAMES, Term } from "./WithCode";

const [FIRST_STORY, ...OTHER_STORIES] = STORIES;

const REPOSITORY_URL = "https://github.com/topheman/webrtc-remote-control";

/** Tag of the cards that stand out, by story id. */
const TAGS = new Map([
  [FIRST_STORY!.id, "Start here"],
  [FREE_PLAY.id, "Free play"],
  [WEBRTC_STORIES[0]!.id, "Deep dive"],
]);

function StoryLinks({
  game,
  stories,
  label,
}: {
  game: Game;
  stories: Story[];
  label: string;
}) {
  return (
    <nav className="stories" aria-label={label}>
      {stories.map(({ id, icon, title, question }) => (
        <a key={id} href={`#${id}`}>
          <span className="icon" aria-hidden="true">
            {icon}
          </span>
          <span className="card-title">
            <b>
              {title}
              {game.done.has(id) && " ✓"}
            </b>
            {TAGS.has(id) && <span className="tag">{TAGS.get(id)}</span>}
          </span>
          <small>{question}</small>
        </a>
      ))}
    </nav>
  );
}

/** The header of the other pages of the site. Its title is no `h1`: the menu has its own. */
function SiteHeader() {
  return (
    <header className="site-header">
      <ul className="site-networks">
        <li className="twitter">
          <a href="https://twitter.com/topheman" title="@topheman on twitter">
            <span className="icon"></span>
            <span className="desc">Twitter</span>
          </a>
        </li>{" "}
        <li className="github">
          <a href={REPOSITORY_URL} title="topheman on github">
            <span className="icon"></span>
            <span className="desc">Github</span>
          </a>
        </li>
      </ul>
      <p className="title">
        <a href="../index.html" title="🏠 Homepage">
          webrtc-remote-control / how it works
        </a>
      </p>
    </header>
  );
}

/** What to do next with the library, for a visitor the stories convinced. */
function BuildYourOwn() {
  return (
    <section className="build" aria-labelledby="build-title">
      <h2 id="build-title">Build your own</h2>
      <p>
        <strong>webrtc-remote-control</strong> handles these connections for
        you: a phone becomes the remote of a web page, with no app to install.
      </p>
      <pre>
        <code>npm install peerjs @webrtc-remote-control/core</code>
      </pre>
      <div className="build-links">
        <a className="main" href="../index.html#demos">
          Try the demos
        </a>
        <a href={REPOSITORY_URL}>GitHub</a>
      </div>
    </section>
  );
}

/** QR code of the page's current address, without the story or `index.html`, to open it on another phone. */
function PageQrcode() {
  const { origin, host } = window.location;
  const pathname = window.location.pathname.replace(/index\.html$/, "");
  const url = origin + pathname;
  return (
    <div className="page-qrcode">
      <QrcodeDisplay data={url} />
      <a href={url}>{host + pathname}</a>
    </div>
  );
}

/** Every story, and free play in second place so that nobody misses it. */
export default function Menu({ game }: { game: Game }) {
  return (
    <>
      <SiteHeader />
      <main className="menu">
        <h1>A phone, a screen, and everything that can go wrong</h1>
        <p className="lead">
          See how web pages connect over WebRTC, lose each other, and meet
          again, with <strong>webrtc-remote-control</strong>, an open source
          library for JavaScript, React and Vue. Pick a story, or take over and
          break things yourself.
        </p>
        <div className="level-choice">
          <LevelChoice game={game} />
          <span aria-live="polite">
            {game.inside
              ? "What the browser, PeerJS and the library (webrtc-remote-control) each do."
              : "What happens, and what your code is told."}
          </span>
        </div>
        <StoryLinks
          game={game}
          stories={[FIRST_STORY!, FREE_PLAY, ...OTHER_STORIES]}
          label="Stories"
        />
        <section className="about-webrtc">
          <h2>Curious about WebRTC itself?</h2>
          <p>What the browser does by itself, whatever the library.</p>
          <StoryLinks game={game} stories={WEBRTC_STORIES} label="WebRTC" />
        </section>
        <section className="vanilla" aria-labelledby="vanilla-title">
          <h2 id="vanilla-title">And with WebRTC alone?</h2>
          <p>What the browser fires behind each event of the library.</p>
          <p className="legend">
            Each colour tells whose word it is, here and in the stories:{" "}
            {(["library", "peerjs", "browser"] as const).map((layer) => (
              <b key={layer} data-layer={layer}>
                {LAYER_NAMES[layer]}
              </b>
            ))}
          </p>
          <dl>
            {VANILLA.map(({ name, text }) => (
              <div key={name}>
                <dt>
                  <Term word={name} />
                </dt>
                <dd>
                  <WithCode text={text} explained />
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <p className="fine-print">
          This is a simulation: the messages are not sent anywhere. The events,
          their order and the retry delays are those of the library. The time a
          browser takes to notice a cut varies in real life.
        </p>
        <BuildYourOwn />
        <PageQrcode />
        <footer-display
          from={2022}
          to={new Date().getFullYear()}
          share-text="How do web pages connect over #WebRTC, lose each other, and meet again? Short animated stories to play with"
          share-url="https://webrtc-remote-control.vercel.app/how-it-works/"
        />
      </main>
    </>
  );
}
