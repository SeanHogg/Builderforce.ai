import { escapeHtml } from '@builderforce/creation-canvas-contract';

/**
 * The stretches of a document `richText` writes into HTML other than as escaped text: emphasis, links,
 * images and code within one line, and the comment a page break is stored as.
 */

const CODE_SPAN = /`([^`\n]+)`/g;
const ESCAPED = /\\([\\*_`~[\]])/g;
/** A placeholder no document contains — it is taken out of the source first — so a finished piece of markup
 * held under one cannot collide with the text around it. */
const MASK = '\u0000';
const HELD = new RegExp(`${MASK}(\\d+)${MASK}`, 'g');

/** Schemes that run rather than open. Such a link stays the text it was written as. */
const RUNS = /^(?:javascript|vbscript|data):/i;
/** Browsers skip whitespace and control characters when they read a scheme, so they are skipped here. */
const opens = (url: string): boolean => !RUNS.test(url.replace(/[^!-\uffff]/g, ''));

/**
 * Replace every `<opener>label](url "title")` in escaped text.
 *
 * A scanner rather than a regular expression, which starts over at each opener and so takes quadratic time on a
 * line of brackets that never close. Here no stretch is read twice: a label ends at the first `]`, so when no
 * target follows that one, every opener before it has failed too; and the end of a URL, once found, is kept
 * until the scan passes it.
 */
function replaceTargets(source: string, opener: '![' | '[', write: (match: string, label: string, url: string) => string): string {
  const urlEnds = /[)\s]/g;
  const title = /\s+&quot;[^&]*&quot;\)/y;
  let urlEnd = -1;
  /** Where the target whose URL ends at `urlEnd` ends itself; -1 when it is not one. */
  let targetEnd = -1;
  let written = '';
  let copied = 0;
  let from = 0;
  for (;;) {
    const start = source.indexOf(opener, from);
    const close = start < 0 ? -1 : source.indexOf(']', start + opener.length);
    if (close < 0) return written + source.slice(copied);
    from = close + 1;
    // A link needs a label; an image does not.
    if (source[from] !== '(' || (opener === '[' && close === start + 1)) continue;
    const url = from + 1;
    if (urlEnd < url) {
      urlEnds.lastIndex = url;
      const end = urlEnds.exec(source);
      // No later URL ends either.
      if (!end) return written + source.slice(copied);
      urlEnd = end.index;
      title.lastIndex = urlEnd;
      targetEnd = end[0] === ')' ? urlEnd + 1 : title.test(source) ? title.lastIndex : -1;
    }
    if (targetEnd < 0 || urlEnd === url) continue;
    written += source.slice(copied, start) + write(source.slice(start, targetEnd), source.slice(start + opener.length, close), source.slice(url, urlEnd));
    copied = targetEnd;
    from = targetEnd;
  }
}

/**
 * Emphasis, links, images and code within ONE unmarked stretch.
 *
 * Every tag with an attribute, and every code span, is finished and held aside before the next rule runs:
 * `**` inside backticks is literal text, and a rule matching across an attribute would rewrite the tag.
 */
export function emphasisToHtml(raw: string): string {
  /** Each held piece as HTML, and as the (escaped) source it came from — which is what an attribute shows. */
  const held: { html: string; source: string }[] = [];
  const hold = (html: string, source: string): string => {
    held.push({ html, source });
    return `${MASK}${held.length - 1}${MASK}`;
  };
  const sourceOf = (value: string): string => value.replace(HELD, (_match, index: string) => held[Number(index)]!.source);
  const attribute = (value: string): string => sourceOf(value).replace(ESCAPED, '$1');

  const masked = raw.replaceAll(MASK, '')
    .replace(CODE_SPAN, (match, code: string) => hold(`<code>${escapeHtml(code)}</code>`, escapeHtml(match)));
  const pictured = replaceTargets(escapeHtml(masked), '![', (match, alt, src) =>
    hold(`<img src="${attribute(src)}" alt="${attribute(alt)}">`, sourceOf(match)));
  return replaceTargets(pictured, '[', (match, text, url) => {
    const href = attribute(url);
    return opens(href) ? `${hold(`<a href="${href}">`, '')}${text}</a>` : match;
  })
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w\\])__([^_]+)__/g, '$1<strong>$2</strong>')
    .replace(/(^|[^*\\])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    // Intra-word underscores are literal in GFM (`snake_case` is not emphasis),
    // so italics need a non-word character in front.
    .replace(/(^|[^\w\\])_([^_\n]+)_/g, '$1<em>$2</em>')
    .replace(ESCAPED, '$1')
    .replace(HELD, (_match, index: string) => held[Number(index)]!.html);
}

/** Comment text without the run of dashes that would end the comment it is written into. */
const withoutTerminator = (data: string): string => data.replace(/--+>?/g, '');

/**
 * A stored comment as an HTML comment. Its angle brackets are written as entities: a parser ends a comment
 * at `>` in more places than `-->`, and a reader of the HTML string looks for tags without skipping comments.
 */
export function commentToHtml(data: string): string {
  return `<!--${withoutTerminator(data).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}-->`;
}

/** The comment {@link commentToHtml} wrote, as it is stored; empty when there is nothing in it. */
export function commentToMarkdown(data: string): string {
  const text = withoutTerminator(data.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')).trim();
  return text ? `<!--${text}-->` : '';
}
