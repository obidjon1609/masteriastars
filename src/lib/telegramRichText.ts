export type CustomEmojiKey =
  | 'star'
  | 'diamond'
  | 'card'
  | 'check'
  | 'gift'
  | 'bolt'
  | 'crown'
  | 'shield';

export interface CustomEmojiEntry {
  emojiId: string;
  fallback: string;
  label: string;
}

export type CustomEmojiMap = Record<CustomEmojiKey, CustomEmojiEntry>;

export const DEFAULT_CUSTOM_EMOJIS: CustomEmojiMap = {
  star: { emojiId: '5368324170671202286', fallback: '⭐', label: 'Stars yulduzcha' },
  diamond: { emojiId: '5472146462362048818', fallback: '💎', label: 'Olmos (Narxlar)' },
  card: { emojiId: '5258093637450866522', fallback: '💳', label: "Karta to'lovi" },
  check: { emojiId: '5368324170671202286', fallback: '✅', label: 'Tasdiqlandi' },
  gift: { emojiId: '5372981976804366741', fallback: '🎁', label: 'Bonus / Taklif' },
  bolt: { emojiId: '5456140674028019486', fallback: '⚡', label: 'Tezkor yetkazish' },
  crown: { emojiId: '5472146462362048818', fallback: '👑', label: 'Admin / VIP' },
  shield: { emojiId: '5456140674028019486', fallback: '🛡️', label: 'Himoya / Kafolat' },
};

export function sanitizeCustomEmojiId(raw: string): string {
  return raw.replace(/[^0-9]/g, '').slice(0, 32);
}

export function formatCustomEmojiTag(emojiId: string, fallback: string, enabled: boolean): string {
  const cleanId = sanitizeCustomEmojiId(emojiId);
  if (!enabled || !cleanId) return fallback;
  return `<tg-emoji emoji-id="${cleanId}">${fallback}</tg-emoji>`;
}

export function stripTelegramCustomEmojis(html: string): string {
  return html.replace(/<tg-emoji\b[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1');
}

export type RichTextNode =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: RichTextNode[] }
  | { type: 'italic'; children: RichTextNode[] }
  | { type: 'underline'; children: RichTextNode[] }
  | { type: 'strike'; children: RichTextNode[] }
  | { type: 'code'; value: string }
  | { type: 'pre'; value: string }
  | { type: 'spoiler'; children: RichTextNode[] }
  | { type: 'blockquote'; expandable: boolean; children: RichTextNode[] }
  | { type: 'link'; href: string; children: RichTextNode[] }
  | { type: 'customEmoji'; emojiId: string; fallback: string };

const TAG_REGEX = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;

function extractAttr(attrs: string, attrName: string): string {
  const doubleQuoted = new RegExp(`${attrName}\\s*=\\s*"([^"]*)"`, 'i').exec(attrs);
  if (doubleQuoted) return doubleQuoted[1];
  const singleQuoted = new RegExp(`${attrName}\\s*=\\s*'([^']*)'`, 'i').exec(attrs);
  if (singleQuoted) return singleQuoted[1];
  return '';
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseTelegramRichHtml(input: string): RichTextNode[] {
  if (!input) return [];

  interface Frame {
    tag: string;
    attrs: string;
    children: RichTextNode[];
  }

  const root: Frame = { tag: 'root', attrs: '', children: [] };
  const stack: Frame[] = [root];

  let lastIndex = 0;
  TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TAG_REGEX.exec(input)) !== null) {
    const fullMatch = match[0];
    const tagName = match[1].toLowerCase();
    const attrs = match[2] || '';
    const isClosing = fullMatch.startsWith('</');

    if (match.index > lastIndex) {
      const textVal = input.slice(lastIndex, match.index);
      if (textVal) {
        stack[stack.length - 1].children.push({ type: 'text', value: textVal });
      }
    }
    lastIndex = TAG_REGEX.lastIndex;

    const current = stack[stack.length - 1];
    // Treat tags inside <code> or <pre> as literal text until closed
    if ((current.tag === 'code' || current.tag === 'pre') && !(isClosing && tagName === current.tag)) {
      current.children.push({ type: 'text', value: fullMatch });
      continue;
    }

    if (!isClosing) {
      stack.push({ tag: tagName, attrs, children: [] });
      continue;
    }

    // Closing tag: find matching open frame from top
    let foundIdx = -1;
    for (let i = stack.length - 1; i >= 1; i--) {
      if (stack[i].tag === tagName) {
        foundIdx = i;
        break;
      }
    }

    if (foundIdx === -1) {
      current.children.push({ type: 'text', value: fullMatch });
      continue;
    }

    // Pop any unclosed inner frames back into parent
    while (stack.length - 1 > foundIdx) {
      const orphan = stack.pop()!;
      stack[stack.length - 1].children.push(...orphan.children);
    }

    const frame = stack.pop()!;
    const parent = stack[stack.length - 1];
    const node = buildNodeFromFrame(frame);
    parent.children.push(node);
  }

  if (lastIndex < input.length) {
    stack[stack.length - 1].children.push({ type: 'text', value: input.slice(lastIndex) });
  }

  while (stack.length > 1) {
    const unclosed = stack.pop()!;
    stack[stack.length - 1].children.push(...unclosed.children);
  }

  return root.children;
}

function collectPlainText(nodes: RichTextNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code' || n.type === 'pre') return n.value;
      if (n.type === 'customEmoji') return n.fallback;
      return collectPlainText(n.children);
    })
    .join('');
}

function buildNodeFromFrame(frame: { tag: string; attrs: string; children: RichTextNode[] }): RichTextNode {
  switch (frame.tag) {
    case 'b':
    case 'strong':
      return { type: 'bold', children: frame.children };
    case 'i':
    case 'em':
      return { type: 'italic', children: frame.children };
    case 'u':
      return { type: 'underline', children: frame.children };
    case 's':
    case 'del':
      return { type: 'strike', children: frame.children };
    case 'code':
      return { type: 'code', value: collectPlainText(frame.children) };
    case 'pre':
      return { type: 'pre', value: collectPlainText(frame.children) };
    case 'tg-spoiler':
      return { type: 'spoiler', children: frame.children };
    case 'blockquote':
      return {
        type: 'blockquote',
        expandable: /\bexpandable\b/i.test(frame.attrs),
        children: frame.children,
      };
    case 'a': {
      const href = extractAttr(frame.attrs, 'href');
      if (isSafeHttpUrl(href)) {
        return { type: 'link', href, children: frame.children };
      }
      return { type: 'text', value: collectPlainText(frame.children) };
    }
    case 'tg-emoji': {
      const emojiId = sanitizeCustomEmojiId(extractAttr(frame.attrs, 'emoji-id'));
      const fallback = collectPlainText(frame.children) || '⭐';
      return { type: 'customEmoji', emojiId, fallback };
    }
    default:
      return { type: 'text', value: collectPlainText(frame.children) };
  }
}
