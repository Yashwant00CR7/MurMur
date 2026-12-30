// client/src/components/chat/FormattedText.jsx
// *bold* _italic_ ~struck~ `code` ```block```, links, @names, lists and > quotes.
import React from "react";
import { useNavigate } from "react-router-dom";
import { plain } from "../../utils/rich";

const LINK = /((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]}]|[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/i;
const STYLE = /(^|[\s([{"'*_~])([*_~`])(?=\S)([^\n]*?[^\s])\2(?=$|[\s.,!?;:)\]}"'*_~])/;
const TAG = { "*": "strong", _: "em", "~": "s" };

/** Links to MurMur itself open inside the app. */
export const insidePath = (href) => {
  try {
    const url = new URL(href);
    const ours = [window.location.host, "murmur-app-1itv.onrender.com"];
    return ours.includes(url.host) && /^\/(join|call)\//.test(url.pathname) ? url.pathname : null;
  } catch { return null; }
};

const Link = ({ text }) => {
  const navigate = useNavigate();
  const mail = !/^(https?:|www\.)/i.test(text);
  const href = mail ? `mailto:${text}` : text.startsWith("www.") ? `https://${text}` : text;
  const inside = !mail && insidePath(href);
  return (
    <a
      href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 break-all"
      onClick={(e) => { e.stopPropagation(); if (inside) { e.preventDefault(); navigate(inside); } }}
    >{text}</a>
  );
};

const inline = (text, ctx, key = "") => {
  if (!text) return null;
  const link = LINK.exec(text);
  const style = STYLE.exec(text);
  if (link && (!style || link.index <= style.index + style[1].length)) {
    return [inline(text.slice(0, link.index), ctx, `${key}a`), <Link key={`${key}l`} text={link[0]} />, inline(text.slice(link.index + link[0].length), ctx, `${key}b`)];
  }
  if (style) {
    const from = style.index + style[1].length;
    const Tag = TAG[style[2]];
    return [
      inline(text.slice(0, from), ctx, `${key}a`),
      Tag ? <Tag key={`${key}s`}>{inline(style[3], ctx, `${key}i`)}</Tag>
        : <code key={`${key}s`} className="px-1 py-0.5 rounded bg-black/15 dark:bg-white/10 font-mono text-[0.9em]">{style[3]}</code>,
      inline(text.slice(from + style[3].length + 2), ctx, `${key}b`)
    ];
  }
  if (ctx.names?.length) {
    const at = ctx.names.map((n) => ({ n, i: text.indexOf(`@${n}`) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i || b.n.length - a.n.length)[0];
    if (at) {
      return [text.slice(0, at.i), <strong key={`${key}m`} className={ctx.isMe ? "" : "text-primary dark:text-secondary"}>@{at.n}</strong>, inline(text.slice(at.i + at.n.length + 1), ctx, `${key}b`)];
    }
  }
  return text;
};

const FormattedText = ({ text, names, isMe }) => {
  const ctx = { names, isMe };
  // Most messages are plain
  if (!/[*_~`>@\n]|^\s*(-|\d+\.) |www\.|https?:/i.test(text)) return <>{text}</>;
  return text.split(/(```[\s\S]+?```)/g).map((part, i) => {
    if (/^```[\s\S]+```$/.test(part)) {
      return <pre key={i} className="my-1 p-2 rounded-xl bg-black/15 dark:bg-white/10 font-mono text-[13px] whitespace-pre-wrap break-words">{part.slice(3, -3).replace(/^\n|\n$/g, "")}</pre>;
    }
    const lines = part.split("\n");
    return lines.map((line, j) => {
      const k = `${i}-${j}`;
      const bullet = line.match(/^\s*[-*] (.+)$/);
      const number = line.match(/^\s*(\d+)\. (.+)$/);
      const quote = line.match(/^> (.+)$/);
      if (bullet || number) {
        return <span key={k} className="flex gap-2"><span className="flex-shrink-0">{bullet ? "•" : `${number[1]}.`}</span><span className="min-w-0">{inline(bullet ? bullet[1] : number[2], ctx, k)}</span></span>;
      }
      if (quote) return <span key={k} className="block border-l-[3px] border-current/40 pl-2 opacity-80">{inline(quote[1], ctx, k)}</span>;
      return <React.Fragment key={k}>{inline(line, ctx, k)}{j < lines.length - 1 && "\n"}</React.Fragment>;
    });
  });
};

export { plain };
export default FormattedText;
