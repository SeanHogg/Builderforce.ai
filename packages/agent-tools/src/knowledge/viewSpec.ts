/**
 * knowledge/viewSpec.ts — what to show in the visualizer (docs/specs/code-dossier.md §3). Defined here because the tools that
 * carry it live in agent-tools; `knowledge-graph-view` re-exports it. `parseViewSpec` is the ONE validator for tool arguments
 * and URL intents. Pure; Worker- and browser-safe.
 */

export const VIEW_IDS = ['world', 'transit', 'system', 'graph', '3d', 'map', 'heat', 'style', 'features', 'sequence', 'flow', 'data', 'list'] as const;
/** Stored intents and the stage use the historical transit id for the World camera. */
export type ViewId = Exclude<(typeof VIEW_IDS)[number], 'world'>;

export const VIEW_HEIGHTS = ['loc', 'parts', 'changes'] as const;
const HEIGHTS = VIEW_HEIGHTS;

export const REPLAY_MODES = ['live', 'commit', 'range'] as const;
export type ReplayMode = (typeof REPLAY_MODES)[number];

/** Timeline position on the Agent World shell (§4.7). */
export interface ViewSpecReplay {
    mode: ReplayMode;
    commit?: string;
    from?: string;
    to?: string;
}

/**
 * Which chat the world focuses (eye / dim). A string is a chat id; an object may also
 * name whether that chat is being watched.
 */
export type ViewSpecChat = string | { id: string; watch?: boolean };

/** Which agents the world shows. A string list, or a focus plus an optional allow-list. */
export type ViewSpecAgents = string[] | { ids?: string[]; focus?: string };

export interface ViewSpec {
    title: string;
    say?: string;
    view: ViewId;
    /** NodeRef: drill to it. */
    scope?: string;
    /** NodeRef: select it (opens its card). */
    select?: string;
    line?: number;
    /** NodeRefs. */
    highlight?: string[];
    dimOthers?: boolean;
    /** A LensId. */
    lens?: string;
    /** A MetricId (owner, churn, …). */
    colourBy?: string;
    height?: (typeof HEIGHTS)[number];
    pieces: string[];
    /** Chat the shell focuses (Needs you / Chats). */
    chat?: ViewSpecChat;
    /** Agents the shell shows or follows. */
    agents?: ViewSpecAgents;
    /** Live / commit / range replay on the timeline. */
    replay?: ViewSpecReplay;
}

export const VIEW_SPEC_LIMITS = { text: 512, refs: 200, pieces: 50 } as const;

const OPTIONAL_TEXTS = ['say', 'scope', 'select', 'lens', 'colourBy'] as const;

const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= VIEW_SPEC_LIMITS.text;
const isTexts = (v: unknown, cap: number): v is string[] => Array.isArray(v) && v.length <= cap && v.every(isText);
const isOneOf = <T extends string>(v: unknown, values: readonly T[]): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);

function parseChat(value: unknown): ViewSpecChat | null | undefined {
    if (value === undefined) return undefined;
    if (isText(value) && value.trim()) return value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const chat = value as Record<string, unknown>;
    if (!isText(chat.id) || !chat.id.trim()) return null;
    if (chat.watch !== undefined && typeof chat.watch !== 'boolean') return null;
    return chat.watch === undefined ? { id: chat.id } : { id: chat.id, watch: chat.watch };
}

function parseAgents(value: unknown): ViewSpecAgents | null | undefined {
    if (value === undefined) return undefined;
    if (Array.isArray(value)) return isTexts(value, VIEW_SPEC_LIMITS.refs) ? [...value] : null;
    if (!value || typeof value !== 'object') return null;
    const agents = value as Record<string, unknown>;
    if (agents.ids !== undefined && !isTexts(agents.ids, VIEW_SPEC_LIMITS.refs)) return null;
    if (agents.focus !== undefined && !isText(agents.focus)) return null;
    if (agents.ids === undefined && agents.focus === undefined) return null;
    return {
        ...(Array.isArray(agents.ids) ? { ids: [...agents.ids] } : {}),
        ...(typeof agents.focus === 'string' ? { focus: agents.focus } : {}),
    };
}

function parseReplay(value: unknown): ViewSpecReplay | null | undefined {
    if (value === undefined) return undefined;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const replay = value as Record<string, unknown>;
    if (!isOneOf(replay.mode, REPLAY_MODES)) return null;
    if (replay.commit !== undefined && !isText(replay.commit)) return null;
    if (replay.from !== undefined && !isText(replay.from)) return null;
    if (replay.to !== undefined && !isText(replay.to)) return null;
    if (replay.mode === 'live') return { mode: 'live' };
    if (replay.mode === 'commit') return { mode: 'commit', ...(typeof replay.commit === 'string' ? { commit: replay.commit } : {}) };
    return {
        mode: 'range',
        ...(typeof replay.from === 'string' ? { from: replay.from } : {}),
        ...(typeof replay.to === 'string' ? { to: replay.to } : {}),
    };
}

/** The spec `value` states, holding only the known keys; undefined when any of them is invalid. */
export function parseViewSpec(value: unknown): ViewSpec | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const v = value as Record<string, unknown>;
    if (!isText(v.title) || !v.title.trim() || !isOneOf(v.view, VIEW_IDS)) return undefined;
    const spec: ViewSpec = { title: v.title, view: v.view === 'world' ? 'transit' : v.view, pieces: [] };
    for (const key of OPTIONAL_TEXTS) {
        const text = v[key];
        if (text === undefined) continue;
        if (!isText(text)) return undefined;
        spec[key] = text;
    }
    if (v.line !== undefined) {
        if (!Number.isInteger(v.line) || (v.line as number) < 1) return undefined;
        spec.line = v.line as number;
    }
    if (v.highlight !== undefined) {
        if (!isTexts(v.highlight, VIEW_SPEC_LIMITS.refs)) return undefined;
        spec.highlight = [...v.highlight];
    }
    if (v.pieces !== undefined) {
        if (!isTexts(v.pieces, VIEW_SPEC_LIMITS.pieces)) return undefined;
        spec.pieces = [...v.pieces];
    }
    if (v.height !== undefined) {
        if (!isOneOf(v.height, HEIGHTS)) return undefined;
        spec.height = v.height;
    }
    if (v.dimOthers !== undefined) {
        if (typeof v.dimOthers !== 'boolean') return undefined;
        spec.dimOthers = v.dimOthers;
    }
    const chat = parseChat(v.chat);
    if (chat === null) return undefined;
    if (chat) spec.chat = chat;
    const agents = parseAgents(v.agents);
    if (agents === null) return undefined;
    if (agents) spec.agents = agents;
    const replay = parseReplay(v.replay);
    if (replay === null) return undefined;
    if (replay) spec.replay = replay;
    return spec;
}

function toBase64Url(text: string): string {
    let binary = '';
    for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** base64url of the spec's JSON, for links. */
export function encodeViewSpec(spec: ViewSpec): string {
    return toBase64Url(JSON.stringify(spec));
}

export function decodeViewSpec(text: string): ViewSpec | undefined {
    try {
        return parseViewSpec(JSON.parse(fromBase64Url(text)));
    } catch {
        // error-logging: a hand-edited or truncated link is expected input; the answer is undefined (spec: never a broken board)
        return undefined;
    }
}
