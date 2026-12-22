/**
 * The terminal's clipboard rules and buffer reading, kept free of xterm so they are
 * unit-testable: `Terminal.tsx` feeds xterm's key events and active buffer in.
 *
 * The clipboard chords follow the platform:
 * - Windows / Linux: Ctrl+C with text selected copies (every IDE terminal does this);
 *   with nothing selected it is the interrupt (`^C`) the shell expects. Ctrl+Shift+C
 *   always copies; Ctrl+V and Ctrl+Shift+V paste.
 * - macOS: Cmd+C copies a selection and Cmd+V pastes; Ctrl+C is ALWAYS the interrupt.
 */

/**
 * What a key event in the terminal does. `pass` lets xterm handle it as typed.
 * `paste` keeps xterm from turning the key into a `^V` control byte, so the browser's own
 * paste event reaches xterm's paste handling (and from there the shell's input) — no
 * clipboard-read permission prompt, unlike `navigator.clipboard.readText`.
 * `swallow` is the keypress/keyup of a clipboard chord: the keydown decided it, and
 * xterm must not see the rest (Firefox would otherwise leak a `c`/`v` to the shell).
 */
export type TerminalKeyAction = 'copy' | 'paste' | 'swallow' | 'pass';

/** The `navigator` fields the platform check reads. */
export interface NavigatorPlatformLike {
  platform?: string;
  userAgentData?: { platform?: string };
}

/** macOS / iOS, where Cmd — not Ctrl — is the clipboard modifier. */
export function isMacPlatform(nav: NavigatorPlatformLike | undefined): boolean {
  const platform = nav?.userAgentData?.platform || nav?.platform || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** The fields of a `KeyboardEvent` the decision reads. */
export interface TerminalKeyEventLike {
  type: string;
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** The platform's clipboard chord this event is (`Ctrl+C/V`, or `Cmd+C/V` on a Mac), if any. */
function clipboardChord(event: TerminalKeyEventLike, isMac: boolean): 'copy' | 'paste' | null {
  if (event.altKey) return null;
  const modifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!modifier) return null;
  const key = event.key.toLowerCase();
  return key === 'c' ? 'copy' : key === 'v' ? 'paste' : null;
}

export function terminalKeyAction(
  event: TerminalKeyEventLike,
  { hasSelection, isMac }: { hasSelection: boolean; isMac: boolean },
): TerminalKeyAction {
  const chord = clipboardChord(event, isMac);
  // Not a clipboard chord on this platform (Ctrl+C on a Mac included): xterm's — the interrupt.
  if (!chord) return 'pass';
  // The keydown decided the chord; its keypress/keyup never reach the shell.
  if (event.type !== 'keydown') return 'swallow';
  if (chord === 'paste') return 'paste';
  if (hasSelection) return 'copy';
  // Ctrl+Shift+C always copies (Windows / Linux).
  if (!isMac && event.shiftKey) return 'copy';
  // Nothing selected: Ctrl+C is the interrupt, Cmd+C does nothing — xterm's call.
  return 'pass';
}

/** The slice of xterm's `IBuffer` the reader needs. */
export interface TerminalBufferLike {
  length: number;
  getLine(index: number): { isWrapped: boolean; translateToString(trimRight?: boolean): string } | undefined;
}

/**
 * The whole buffer (scrollback included) as plain text: a soft-wrapped row joins the
 * row before it, each row's trailing padding is trimmed, and the empty rows below the
 * last output (the unused part of the viewport) are dropped.
 */
export function readTerminalBuffer(buffer: TerminalBufferLike): string {
  const lines: string[] = [];
  for (let index = 0; index < buffer.length; index += 1) {
    const line = buffer.getLine(index);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return trimTrailingBlankLines(lines).join('\n');
}

export function trimTrailingBlankLines(lines: readonly string[]): string[] {
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(0, end);
}
