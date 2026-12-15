import ReactMarkdown from "react-markdown";
import gfm from "remark-gfm";
export default function Markdown({ body }: { body: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[gfm]}
      skipHtml
      components={{
        img: ({ alt }) => <span>{alt}</span>,
        a: ({ children }) => <span className="accent">{children}</span>,
      }}
    >
      {body}
    </ReactMarkdown>
  );
}
