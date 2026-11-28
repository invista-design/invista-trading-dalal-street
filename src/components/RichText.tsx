import { Fragment, type ReactNode } from "react";

/**
 * Renders the organiser's plain text format safely (no HTML is ever injected):
 * "# " section, "## " subsection, "- " bullet, "| a | b |" table row (first row is the header), "**bold**",
 * blank line between paragraphs.
 */
type Block =
  | { kind: "h1" | "h2" | "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "table"; rows: string[][] };

export function parseRichText(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of src.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h2", text: line.slice(3).trim() });
    } else if (line.startsWith("# ")) {
      flush();
      blocks.push({ kind: "h1", text: line.slice(2).trim() });
    } else if (line.startsWith("- ")) {
      flush();
      if (last?.kind === "ul") last.items.push(line.slice(2).trim());
      else blocks.push({ kind: "ul", items: [line.slice(2).trim()] });
    } else if (line.startsWith("|")) {
      flush();
      const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      if (last?.kind === "table") last.rows.push(cells);
      else blocks.push({ kind: "table", rows: [cells] });
    } else para.push(line);
  }
  flush();
  return blocks;
}

export const slugOf = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
}

export function RichText({ text }: { text: string }) {
  return (
    <div className="rich space-y-4 leading-relaxed">
      {parseRichText(text).map((b, i) => {
        if (b.kind === "h1")
          return (
            <h2 key={i} id={slugOf(b.text)} className="font-display scroll-mt-6 border-b border-rule pt-6 pb-2 text-2xl text-gold-soft">
              {inline(b.text)}
            </h2>
          );
        if (b.kind === "h2")
          return (
            <h3 key={i} className="pt-2 text-lg font-semibold">
              {inline(b.text)}
            </h3>
          );
        if (b.kind === "ul")
          return (
            <ul key={i} className="list-disc space-y-1.5 pl-6">
              {b.items.map((x, j) => (
                <li key={j}>{inline(x)}</li>
              ))}
            </ul>
          );
        if (b.kind === "table") {
          const [head, ...rows] = b.rows;
          return (
            <div key={i} className="overflow-x-auto">
              <table className="grid-t">
                <thead>
                  <tr>
                    {head.map((c, j) => (
                      <th key={j}>{inline(c)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, k) => (
                    <tr key={k}>
                      {r.map((c, j) => (
                        <td key={j}>{inline(c)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={i}>{inline(b.text)}</p>;
      })}
    </div>
  );
}
