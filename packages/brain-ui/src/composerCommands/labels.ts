/**
 * The strings the composer command rows draw themselves (the reply's own text comes from the host that
 * produced it). Hosts pass their localized bundle; the English defaults keep the component usable unmapped.
 */
export interface ComposerCommandRowLabels {
  /** Under a command's line while the host has not answered. */
  running: string;
  /** Under a command's line that has no reply and none is coming (the panel reloaded or the host restarted). */
  interrupted: string;
  /** The dismiss button of a reply shown outside the transcript. */
  dismiss: string;
  /** A command could not be recorded because no chat exists to hold it (shown in place of its reply). */
  noChat: string;
}

export const DEFAULT_COMPOSER_COMMAND_ROW_LABELS: ComposerCommandRowLabels = {
  running: 'Running…',
  interrupted: 'Interrupted — no reply was recorded.',
  dismiss: 'Dismiss',
  noChat: 'There is no chat to record the command in.',
};

export function composerCommandRowLabels(overrides?: Partial<ComposerCommandRowLabels>): ComposerCommandRowLabels {
  return { ...DEFAULT_COMPOSER_COMMAND_ROW_LABELS, ...overrides };
}
