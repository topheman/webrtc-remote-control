import "../../shared/js/components/footer-display";
import QrcodeDisplay from "../../shared/js/components/QrcodeDisplay";
import type { Game } from "./game";
import LevelChoice from "./LevelChoice";
import { FREE_PLAY, STORIES, WEBRTC_STORIES } from "./stories";
import type { Story } from "./stories";
import { VANILLA } from "./vanilla";
import WithCode, { LAYER_NAMES, Term } from "./WithCode";

const [FIRST_STORY, ...OTHER_STORIES] = STORIES;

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
    <main className="menu">
      <a href="../index.html">&larr; webrtc-remote-control</a>
      <h1>A phone, a screen, and everything that can go wrong</h1>
      <p>Pick a story, or take over and break things yourself.</p>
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
      <PageQrcode />
      <footer-display
        from={2022}
        to={new Date().getFullYear()}
        share-text="How do web pages connect over #WebRTC, lose each other, and meet again? Short animated stories to play with"
        share-url="https://webrtc-remote-control.vercel.app/how-it-works/"
      />
    </main>
  );
}
