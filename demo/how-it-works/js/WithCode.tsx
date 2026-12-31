/** The browser's own words, which keep its colour in a row about the library. */
const BROWSER_WORDS = new Set([
  "online",
  "open",
  "pagehide",
  "sessionStorage",
  "visibilitychange",
]);

/** `text` with its `backticked` parts as code elements. */
export default function WithCode({ text }: { text: string }) {
  return text.split("`").map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <code
        key={index}
        data-layer={BROWSER_WORDS.has(part) ? "browser" : undefined}
      >
        {part}
      </code>
    ),
  );
}
