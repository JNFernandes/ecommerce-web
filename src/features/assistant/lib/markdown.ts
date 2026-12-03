/**
 * The allowlist Markdown of assistant answers (specs/006-assistant-approval research R6). The text
 * becomes a tiny tree that `AssistantText` renders as React elements, so it can never become
 * markup. Supported: paragraphs and line breaks, `**strong**`, `*em*` / `_em_`, `` `code` ``,
 * one level of `- ` / `* ` and `1. ` lists, and `[text](url)` links whose URL is absolute
 * `http:` or `https:`. Everything else (HTML, images, headings, tables, code fences, nested lists,
 * any other link) stays text, character for character.
 *
 * The parser is pure and linear: each search for a closing marker is cached, so no input makes it
 * scan the same text again and again.
 */

export type Inline =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'strong'; readonly children: readonly Inline[] }
  | { readonly type: 'em'; readonly children: readonly Inline[] }
  | { readonly type: 'link'; readonly href: string; readonly children: readonly Inline[] };

export type Block =
  | { readonly type: 'paragraph'; readonly lines: readonly (readonly Inline[])[] }
  | {
      readonly type: 'list';
      readonly ordered: boolean;
      readonly items: readonly (readonly Inline[])[];
    };

const BULLET = /^[-*] (.*)$/;
const NUMBERED = /^\d{1,9}\. (.*)$/;
/** Nesting depth of strong / em / link inside each other. */
const MAX_DEPTH = 3;

/** `new URL()` accepts it as absolute `http:` or `https:`: the only links ever rendered. */
function safeHref(raw: string): string | null {
  if (raw === '' || /\s/.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null; // Relative or malformed: shown as text.
  }
}

const isWordChar = (char: string | undefined): boolean =>
  char !== undefined && /[\p{L}\p{N}]/u.test(char);

/**
 * `indexOf` with a per-needle cache: the first occurrence at or after `from` is also the first at
 * or after any later `from` up to it, so repeated searches never rescan.
 */
function searcher(source: string) {
  const cache = new Map<string, { from: number; at: number }>();
  return (needle: string, from: number): number => {
    const hit = cache.get(needle);
    if (hit && hit.from <= from && (hit.at === -1 || hit.at >= from)) return hit.at;
    const at = source.indexOf(needle, from);
    cache.set(needle, { from, at });
    return at;
  };
}

function parseInline(source: string, depth = 0, allowLink = true): Inline[] {
  const nodes: Inline[] = [];
  if (depth >= MAX_DEPTH) return source === '' ? nodes : [{ type: 'text', text: source }];
  const next = searcher(source);
  let buffer = '';
  const flush = () => {
    if (buffer !== '') nodes.push({ type: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < source.length) {
    const char = source.charAt(i);

    if (char === '`') {
      const close = next('`', i + 1);
      if (close > i + 1) {
        flush();
        nodes.push({ type: 'code', text: source.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    } else if (char === '*' && source.charAt(i + 1) === '*') {
      const close = next('**', i + 2);
      const inner = close === -1 ? '' : source.slice(i + 2, close);
      if (inner.trim() !== '' && inner === inner.trim()) {
        flush();
        nodes.push({ type: 'strong', children: parseInline(inner, depth + 1, allowLink) });
        i = close + 2;
        continue;
      }
      // An unclosed or empty `**` stays literal as a pair, never as two emphasis markers.
      buffer += '**';
      i += 2;
      continue;
    } else if (char === '*' || char === '_') {
      const close = next(char, i + 1);
      const inner = close === -1 ? '' : source.slice(i + 1, close);
      const wordSafe =
        char === '*' ||
        (!isWordChar(source.charAt(i - 1)) && !isWordChar(source.charAt(close + 1)));
      if (inner !== '' && inner === inner.trim() && wordSafe) {
        flush();
        nodes.push({ type: 'em', children: parseInline(inner, depth + 1, allowLink) });
        i = close + 1;
        continue;
      }
    } else if (char === '!' && source.charAt(i + 1) === '[') {
      // An image is shown as its literal source: its bracket never starts a link.
      buffer += '![';
      i += 2;
      continue;
    } else if (char === '[' && allowLink) {
      const labelEnd = next(']', i + 1);
      if (labelEnd > i + 1 && source.charAt(labelEnd + 1) === '(') {
        const urlEnd = next(')', labelEnd + 2);
        const href = urlEnd === -1 ? null : safeHref(source.slice(labelEnd + 2, urlEnd));
        if (href !== null) {
          flush();
          nodes.push({
            type: 'link',
            href,
            children: parseInline(source.slice(i + 1, labelEnd), depth + 1, false),
          });
          i = urlEnd + 1;
          continue;
        }
      }
    }

    buffer += char;
    i += 1;
  }
  flush();
  return nodes;
}

interface ListDraft {
  readonly ordered: boolean;
  readonly items: Inline[][];
}

/** Parses assistant text into blocks; the same text always gives the same tree. */
export function parseAssistantMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  const open: { paragraph: Inline[][]; list: ListDraft | null } = { paragraph: [], list: null };

  const closeParagraph = () => {
    if (open.paragraph.length > 0) blocks.push({ type: 'paragraph', lines: open.paragraph });
    open.paragraph = [];
  };
  const closeList = () => {
    if (open.list) blocks.push({ type: 'list', ...open.list });
    open.list = null;
  };

  for (const line of text.split(/\r\n|\r|\n/)) {
    if (line.trim() === '') {
      closeParagraph();
      closeList();
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const ordered = numbered !== null;
      closeParagraph();
      if (open.list?.ordered !== ordered) closeList();
      open.list ??= { ordered, items: [] };
      open.list.items.push(parseInline(item[1] ?? ''));
      continue;
    }
    closeList();
    open.paragraph.push(parseInline(line));
  }
  closeParagraph();
  closeList();
  return blocks;
}
