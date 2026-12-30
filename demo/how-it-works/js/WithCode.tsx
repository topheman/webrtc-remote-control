/** `text` with its `backticked` parts as code elements. */
export default function WithCode({ text }: { text: string }) {
  return text
    .split("`")
    .map((part, index) =>
      index % 2 === 0 ? part : <code key={index}>{part}</code>,
    );
}
