import { marked, type MarkedToken, type Token, type Tokens } from "marked";
import { createElement as el, type ReactNode } from "react";

// Only render the built-in token vocabulary. Neither URLs nor raw HTML reach the DOM.
function render(tokens: Token[], depth = 0): ReactNode {
  if (depth > 32) throw Error("Deep markup");
  const children = (v: Token[]) => render(v, depth + 1);
  return (tokens as MarkedToken[]).map((t, key): ReactNode => {
    switch (t.type) {
      case "text":
        return t.tokens ? children(t.tokens) : t.text;
      case "escape":
      case "image":
        return t.text;
      case "checkbox":
        return el("input", { key, type: "checkbox", checked: t.checked, disabled: true });
      case "br":
      case "hr":
        return el(t.type, { key });
      case "code":
        return el("pre", { key }, el("code", null, t.text));
      case "codespan":
        return el("code", { key }, t.text);
      case "link":
        return el("span", { key, className: "accent" }, children(t.tokens));
      case "heading":
        return el(`h${t.depth}`, { key }, children(t.tokens));
      case "blockquote":
      case "em":
      case "del":
      case "strong":
        return el(t.type, { key }, children(t.tokens));
      case "paragraph":
        return el("p", { key }, children(t.tokens));
      case "list":
        return el(t.ordered ? "ol" : "ul", { key, start: t.start || undefined }, children(t.items));
      case "list_item":
        return el("li", { key }, children(t.tokens));
      case "table": {
        const row = (cells: Tokens.TableCell[], index: number) =>
          el(
            "tr",
            { key: index },
            cells.map((cell, i) =>
              el(
                cell.header ? "th" : "td",
                { key: i, style: { textAlign: cell.align ?? undefined } },
                children(cell.tokens),
              ),
            ),
          );
        return el(
          "table",
          { key },
          el("thead", null, row(t.header, 0)),
          el("tbody", null, t.rows.map(row)),
        );
      }
      default:
        return null;
    }
  });
}
export default function Markdown({ body }: { body: string }) {
  try {
    return render(marked.lexer(body, { gfm: true }));
  } catch {
    return <pre>{body}</pre>;
  }
}
