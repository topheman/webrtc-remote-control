import { useId, useRef } from "react";
import type { FocusEvent } from "react";

import type { Layer } from "./simulation";
import { DOCS, findTerm } from "./terms";

/** What the page calls each layer. */
export const LAYER_NAMES: Record<Layer, string> = {
  browser: "Browser",
  peerjs: "PeerJS",
  library: "Library",
};

const BUBBLE_WIDTH = 320;
const BUBBLE_GAP = 6;
const PAGE_MARGIN = 12;

/** Puts `bubble` under `word`, or above it in the lower half of the window. */
function placeBubble(bubble: HTMLElement, word: HTMLElement) {
  const { left, top, bottom } = word.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const width = Math.min(BUBBLE_WIDTH, clientWidth - 2 * PAGE_MARGIN);
  const isAbove = top > clientHeight / 2;
  const x = Math.min(left, clientWidth - PAGE_MARGIN - width);
  const y = isAbove ? top - BUBBLE_GAP : bottom + BUBBLE_GAP;
  Object.assign(bubble.style, {
    width: `${width}px`,
    left: `${Math.max(PAGE_MARGIN, x) + window.scrollX}px`,
    top: `${y + window.scrollY}px`,
    transform: isAbove ? "translateY(-100%)" : "",
  });
}

/** Whether a bubble is open: the story waits, and the keyboard is not for it. */
export function isBubbleOpen(): boolean {
  return document.querySelector("[popover]:popover-open") !== null;
}

/** `word` as code, which opens a bubble when a term explains it. */
export function Term({ word }: { word: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const term = findTerm(word);
  if (!term) {
    return <code>{word}</code>;
  }
  const { layer, about, link } = term;
  /** Closes the bubble once the focus is neither on the word nor inside it. */
  const closeOnLeave = ({ relatedTarget }: FocusEvent) => {
    if (
      relatedTarget &&
      relatedTarget !== button.current &&
      !bubble.current?.contains(relatedTarget as Node)
    ) {
      bubble.current?.hidePopover();
    }
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="term"
        popoverTarget={id}
        onBlur={closeOnLeave}
      >
        <code data-layer={layer}>{word}</code>
      </button>
      <span
        ref={bubble}
        id={id}
        onBlur={closeOnLeave}
        popover="auto"
        className="bubble-term"
        data-layer={layer}
        onBeforeToggle={(event) => {
          if (event.newState === "open" && button.current) {
            placeBubble(event.currentTarget, button.current);
          }
        }}
      >
        <b>{LAYER_NAMES[layer]}</b> <code>{word}</code>
        <span>{about}</span>
        <a href={link} target="_blank" rel="noreferrer">
          {DOCS[layer]} ↗
        </a>
      </span>
    </>
  );
}

export interface WithCodeProps {
  text: string;
  /** Whether the known words open a bubble, each the first time only. */
  explained?: boolean;
  /** What is read just before: its words are not explained again. */
  before?: string;
}

/** `text` with its `backticked` parts as code elements. */
export default function WithCode({
  text,
  explained = false,
  before = "",
}: WithCodeProps) {
  const parts = text.split("`");
  return parts.map((part, index) => {
    if (index % 2 === 0) {
      return part;
    }
    const isFirst =
      parts.indexOf(part) === index && !before.includes(`\`${part}\``);
    return explained && isFirst ? (
      <Term key={index} word={part} />
    ) : (
      <code key={index} data-layer={findTerm(part)?.layer}>
        {part}
      </code>
    );
  });
}
