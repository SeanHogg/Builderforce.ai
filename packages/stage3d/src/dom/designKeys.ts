/**
 * THE picked-piece keys of every room/world designer (the Room designer's furniture, the Agent World's Design mode): R turns
 * the piece right (Shift+R left), Delete or Backspace removes it. DOM-only and React-free, so the web app's designer hook
 * and the Agent World's grips map a key through this one rule.
 */

/** What a design key does to the picked piece. */
export type DesignKeyAction = 'turnLeft' | 'turnRight' | 'remove';

/**
 * The picked piece's action for a key, or null when it is not a design key. `key` is `KeyboardEvent.key`; `code`
 * (`KeyboardEvent.code`, optional) also matches the physical R key on a layout where R types another letter.
 */
export function designKeyAction(key: string, shift: boolean, code?: string): DesignKeyAction | null {
    if (key === 'r' || key === 'R' || code === 'KeyR') return shift ? 'turnLeft' : 'turnRight';
    return key === 'Delete' || key === 'Backspace' || code === 'Delete' || code === 'Backspace' ? 'remove' : null;
}
