/**
 * THE read of a chat `content` / Anthropic `system` value as text: a plain string is one block,
 * an array of blocks gives each block's `text` ('' for a block without one, e.g. an image), and
 * anything else gives no block. PURE. Callers choose the joiner: the semantic cache joins with a
 * space, the Anthropic bridge drops empty blocks and joins with a blank line.
 */
export function contentBlockTexts(content: unknown): string[] {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  return content.map((block) =>
    block && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string' ? (block as { text: string }).text : '',
  );
}
