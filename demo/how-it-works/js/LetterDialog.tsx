import { useEffect, useRef, useState } from "react";

import Choice from "./Choice";
import { openEnvelope } from "./envelopes";
import type { Envelope } from "./simulation";
import WithCode from "./WithCode";

export interface LetterDialogProps {
  /** The message to open first. */
  letter: Envelope;
  /** Every message to choose from, that one included. */
  letters: Envelope[];
  onClose: () => void;
}

/** Messages of the signaling server, explained line by line or as they travel. */
export default function LetterDialog({
  letter,
  letters,
  onClose,
}: LetterDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [envelope, setEnvelope] = useState(letter);
  const [view, setView] = useState<"explained" | "raw">("explained");
  const { title, text, lines, raw } = openEnvelope(envelope);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const element = dialog.current!;
    let pressedOutside = false;
    // The backdrop belongs to the dialog: only the position tells them apart.
    const isOutside = ({ clientX: x, clientY: y }: MouseEvent) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return x < left || x > right || y < top || y > bottom;
    };
    const press = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    // Both ends of the click, or selecting text out of the dialog closes it.
    const click = (event: MouseEvent) => {
      if (pressedOutside && isOutside(event)) {
        element.close();
      }
    };
    element.addEventListener("pointerdown", press);
    element.addEventListener("click", click);
    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("click", click);
    };
  }, []);

  return (
    <dialog
      className="letter"
      ref={dialog}
      aria-labelledby="letter-title"
      onClose={onClose}
    >
      <header>
        <h2 id="letter-title">{`${title}, from the ${envelope.from}`}</h2>
        <Choice
          label="View"
          options={[
            ["explained", "Explained"],
            ["raw", "Raw"],
          ]}
          value={view}
          onChange={setView}
        />
      </header>
      {letters.length > 1 && (
        <Choice
          label="Message"
          options={letters.map(
            (sent) => [sent.kind, openEnvelope(sent).title] as const,
          )}
          value={envelope.kind}
          onChange={(kind) =>
            setEnvelope(letters.find((sent) => sent.kind === kind)!)
          }
        />
      )}
      <section
        className="letter-body"
        key={envelope.kind}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the keyboard scrolls it
        tabIndex={0}
        aria-label={view}
      >
        {view === "explained" ? (
          <>
            <p>
              <WithCode text={text} />
            </p>
            <ul>
              {lines.map(([code, note]) => (
                <li key={code}>
                  <code>{code}</code>
                  {note && <WithCode text={note} />}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {raw.map(({ title: heading, code }) => (
              <section key={heading}>
                <h3>{heading}</h3>
                <pre>{code}</pre>
              </section>
            ))}
            <p className="fine-print">
              Made up for this simulation, in the format of Chrome and PeerJS.
              Real ids are longer.
            </p>
          </>
        )}
      </section>
      <form method="dialog">
        <button className="main">Close</button>
      </form>
    </dialog>
  );
}
