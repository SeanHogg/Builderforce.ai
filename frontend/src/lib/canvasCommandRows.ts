/**
 * True when a transcript row is a `/` composer command's line or the host's reply (`metadata.composerCommand`): a conversation with
 * the HOST, never a model turn or a person's words on the board. ONE rule for every reader — the same semantics as the server's
 * `isComposerCommandMetadata`: the nested board mark `{ kind: 'input' | 'reply' }` or the flat kind string; an unknown mark is an ordinary row.
 */
export function isCommandTimelineRow(row: { metadata?: { composerCommand?: unknown } | null }): boolean {
  const mark = row.metadata?.composerCommand;
  const isKind = (kind: unknown) => kind === 'input' || kind === 'reply';
  if (isKind(mark)) return true;
  return typeof mark === 'object' && mark !== null && !Array.isArray(mark) && isKind((mark as { kind?: unknown }).kind);
}
