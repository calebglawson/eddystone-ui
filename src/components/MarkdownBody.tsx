import type { ComponentProps } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// A bare URL shows as its site and path start, not the whole address.
function label(href: string) {
  try {
    const u = new URL(href);
    const host = u.hostname.replace(/^www\./, "");
    return u.pathname.length > 1 ? `${host}/…` : host;
  } catch {
    return href;
  }
}

function A({ href = "", children, title }: ComponentProps<"a">) {
  const bare = typeof children === "string" && children === href;
  return (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">
      {bare ? label(href) : children}
    </a>
  );
}

const components = { a: A };
const plugins = [remarkGfm];
// A picture loads from its address by itself, so text written under a prompt injection could send private words out in one.
const disallowed = ["img"];

export default function MarkdownBody({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={plugins} components={components} disallowedElements={disallowed}>
      {children}
    </ReactMarkdown>
  );
}
