/** The ids of the messages a merge of two sessions copied in: written by the merge, and how its undo and the device sync know them. */
const MERGED = 'merge:';

/** What the ids of one merge's messages begin with. */
export const mergedMessagesOf = (mergeId: string): string => `${MERGED}${mergeId}:`;
export const isMergedMessageId = (id: unknown): boolean => typeof id === 'string' && id.startsWith(MERGED);
