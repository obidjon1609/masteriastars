import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { parseTelegramRichHtml, type RichTextNode } from '../lib/telegramRichText';

function SpoilerNode({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => setRevealed((prev) => !prev)}
      title={revealed ? 'Yashirish' : "Ko'rish uchun bosing"}
      className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-xs transition-colors ${
        revealed
          ? 'bg-sky-50 text-sky-900 border border-sky-200'
          : 'bg-slate-200 text-transparent hover:bg-slate-300 select-none'
      }`}
    >
      {children}
    </button>
  );
}

function ExpandableBlockquote({
  expandable,
  children,
}: {
  expandable: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(!expandable);

  return (
    <div className="my-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-700">
      <div className={expanded ? '' : 'line-clamp-3'}>{children}</div>
      {expandable && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-800"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3 h-3" />
              Yig&apos;ish
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              To&apos;liq ko&apos;rish
            </>
          )}
        </button>
      )}
    </div>
  );
}

function renderTextWithBreaks(value: string, keyPrefix: string): ReactNode[] {
  const parts = value.split('\n');
  const out: ReactNode[] = [];
  parts.forEach((part, idx) => {
    if (part) out.push(<span key={`${keyPrefix}-t-${idx}`}>{part}</span>);
    if (idx < parts.length - 1) out.push(<br key={`${keyPrefix}-br-${idx}`} />);
  });
  return out;
}

function renderNodes(nodes: RichTextNode[], prefix = 'n'): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${prefix}-${idx}`;
    const prev = idx > 0 ? nodes[idx - 1] : null;
    switch (node.type) {
      case 'text': {
        const cleaned =
          prev && (prev.type === 'blockquote' || prev.type === 'pre')
            ? node.value.replace(/^\n+/, '')
            : node.value;
        return cleaned ? <span key={key}>{renderTextWithBreaks(cleaned, key)}</span> : null;
      }
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-slate-900">
            {renderNodes(node.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {renderNodes(node.children, key)}
          </em>
        );
      case 'underline':
        return (
          <span key={key} className="underline">
            {renderNodes(node.children, key)}
          </span>
        );
      case 'strike':
        return (
          <span key={key} className="line-through text-slate-400">
            {renderNodes(node.children, key)}
          </span>
        );
      case 'code':
        return (
          <code key={key} className="px-1.5 py-0.5 bg-slate-100 text-slate-800 rounded font-mono text-xs">
            {node.value}
          </code>
        );
      case 'pre':
        return (
          <pre
            key={key}
            className="my-1.5 p-2.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-xs overflow-x-auto"
          >
            {node.value}
          </pre>
        );
      case 'spoiler':
        return <SpoilerNode key={key}>{renderNodes(node.children, key)}</SpoilerNode>;
      case 'blockquote':
        return (
          <ExpandableBlockquote key={key} expandable={node.expandable}>
            {renderNodes(node.children, key)}
          </ExpandableBlockquote>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noreferrer"
            className="text-sky-600 underline hover:text-sky-700"
          >
            {renderNodes(node.children, key)}
          </a>
        );
      case 'customEmoji':
        return (
          <span
            key={key}
            title={`Telegram Premium Custom Emoji ID: ${node.emojiId}`}
            className="inline-flex items-center px-1 py-0.5 mx-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-900 text-xs font-medium align-middle cursor-help"
          >
            <span>{node.fallback}</span>
          </span>
        );
    }
  });
}

export function TelegramRichMessage({ html }: { html: string }) {
  const nodes = parseTelegramRichHtml(html);
  return <div className="space-y-0.5 break-words">{renderNodes(nodes)}</div>;
}
