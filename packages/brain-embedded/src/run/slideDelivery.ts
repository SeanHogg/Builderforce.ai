/** The same authored Markdown feeds Canvas and the Office renderer. */
export interface SlideDeck { title: string; markdown: string }
export type DeliverSlides = (deck: SlideDeck) => Promise<string | void>;

const request = /\b(?:create|make|build|generate|prepare|produce|draft|assemble|design|put together|turn|convert)\b[^.!?\n]{0,100}\b(?:slides?|slide\s*deck|pitch deck|presentation|powerpoint|pptx)\b/i;
const heading = /^#{1,3}\s+(.+)$/;
const numbered = /^(?:\*\*)?\(?slide\s+\d+\s*[:.\-–—]\s*(.+?)\)?(?:\*\*)?$/i;

/** Ignore outline scaffolding and paginate prose, including plain text from tool-free models. */
export function slideDeckForTurn(prompt: string, reply: string, selected = false): SlideDeck | null {
  if (!selected && !request.test(prompt)) return null;
  if (/\b(?:how (?:do|can|to)|do not|don't|never|without|outline only|only an outline)\b/i.test(prompt.split('\n')[0] ?? '')) return null;
  const outline = prompt.split('\n').slice(1).join('\n');
  const input = /^#{1,3}\s+.+/m.test(outline) && !/^#{1,3}\s+.+/m.test(reply) ? outline : reply;
  const source = input.trim().replace(/^\x60{3}(?:markdown|md)?\s*\n([\s\S]*)\n\x60{3}$/i, '$1');
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const first = lines.findIndex(line => heading.test(line) || numbered.test(line));
  const pages: string[] = [];
  let title = first < 0 ? prompt.split('\n')[0]?.slice(0, 100) ?? '' : '';
  let body: string[] = [];
  let size = 0;
  const flush = () => {
    if (title && body.length) pages.push(['## ' + title, ...body].join('\n'));
    body = [];
    size = 0;
  };
  for (const line of lines.slice(Math.max(0, first))) {
    if (/^\*{0,2}to make this a visual slide deck/i.test(line)) break;
    if (!line || /^[-*_]{3,}$/.test(line)) continue;
    const match = heading.exec(line) ?? numbered.exec(line);
    if (match) {
      if (title && !body.length && !pages.length && /title slide/i.test(match[1]!)) continue;
      if (title && !body.length) pages.push('## ' + title);
      flush();
      title = match[1]!.replaceAll('**', '').trim();
      continue;
    }
    const value = line.replace(/^[-*•+]\s+/, '').replaceAll('**', '');
    if (/^your name\/team:/i.test(value)) continue;
    if (/^content(?: \(bullet points\))?:$/i.test(value)) continue;
    if (/^(?:image|visual|speaker notes?|note):/i.test(value)) {
      body.push('Note: ' + value.replace(/^note:\s*/i, ''));
      continue;
    }
    if (/^\|/.test(value)) { body.push(value); continue; }
    for (const part of value.match(/.{1,360}(?:\s|$)|.{360}/gu) ?? []) {
      const cost = Math.ceil(part.length / 68);
      if (size && (body.length >= 8 || size + cost > 10)) flush();
      body.push('- ' + part.trim());
      size += cost;
    }
  }
  flush();
  if (!pages.length || (first < 0 && source.length < 80)) return null;
  return { title: pages[0]!.split('\n')[0]!.slice(3, 163), markdown: pages.join('\n\n') };
}
