/** The shell's remembered choices (tab, mode, hidden chats, coach seen). Storage can throw (private mode); memory is enough then. */

/** The storage a value lives in: the tab's session, or the person's browser (once-per-person things like the coach). */
export type ShellStore = 'session' | 'local';

function storeOf(kind: ShellStore): Storage | undefined {
    try {
        if (kind === 'local') return typeof localStorage === 'undefined' ? undefined : localStorage;
        return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
    } catch {
        // error-logging: a sandboxed webview can throw on reading the storage object itself; nothing is remembered then
        return undefined;
    }
}

export function readRaw(key: string, kind: ShellStore = 'session'): string | null {
    try {
        return storeOf(kind)?.getItem(key) ?? null;
    } catch {
        // error-logging: private mode can throw on storage; the in-memory value is enough
        return null;
    }
}

export function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T, kind: ShellStore = 'session'): T {
    const stored = readRaw(key, kind) ?? '';
    return (allowed as readonly string[]).includes(stored) ? (stored as T) : fallback;
}

export function remember(key: string, value: string, kind: ShellStore = 'session'): void {
    try {
        storeOf(kind)?.setItem(key, value);
    } catch {
        // error-logging: private mode can throw on storage; the in-memory value is enough
    }
}

export const SHELL_KEYS = {
    tab: 'bf.agentWorld.tab',
    mode: 'bf.agentWorld.mode',
    /** The session `mode` was chosen in; empty over the whole World. */
    modeIn: 'bf.agentWorld.modeIn',
    hiddenChats: 'bf.agentWorld.hiddenChats',
    coachSeen: 'bf.agentWorld.coachSeen',
    /** The drawer's dragged widths ({ regular, wide }), per person. */
    drawerWidths: 'bf.agentWorld.drawerWidths',
} as const;
