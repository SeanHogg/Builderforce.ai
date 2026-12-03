/**
 * The ONE way to open the command palette from somewhere that does not own it.
 *
 * `components/workspace/CommandPalette` is mounted once in the shell (by the
 * Sidebar) and owns its own open state and its Ctrl/Cmd+K hotkey. The rail's
 * Search row lives in a different component, so it asks through a window event
 * rather than through a prop chain or a second palette instance.
 */
export const OPEN_COMMAND_PALETTE_EVENT = 'builderforce-open-command-palette';

export function openCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}
