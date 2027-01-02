/**
 * The interaction grammar's ONE pair of tables (the mockup's `ACTIONS` / `AFFORD`, M:2876-2903): every interactive kind
 * names its badge icon, its primary verb and the chips of its action bar, and every chip is one row of `ACTIONS`. A chip
 * shows only where it has a route: the object's own handler (from its {@link HandleTag}) first, else the shell's existing
 * path (`openPlace`, the drill, the drawer's tabs, the agent's chat, its ask). Nothing here draws; `Handles`, `ActionBar`
 * and `WorldTooltip` read it.
 *
 * A layer that draws an interactive object (a landmark, a lot, a kiosk, a board card, a furniture piece, the elevator)
 * spreads {@link handleTag} on its group's `userData`; the interaction layer finds it there. Buildings (the stage's marks)
 * and agents (the crowd) need no tag.
 */

import type { IconName } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import type { AgentPausePort } from '../../viewSpec/worldActivity';
import { OBJECT_ACTIONS, type ObjectAction } from '../../viewSpec/worldEditing';

export const INTERACT_KINDS = [
    'building', 'room', 'site', 'app', 'game', 'creation', 'card', 'kiosk', 'door', 'elevator', 'agent', 'ask', 'furniture', 'nested', 'frame',
    /** Inside an object: a part, and one with parts of its own. */
    'part', 'partRoom',
] as const;
export type InteractKind = (typeof INTERACT_KINDS)[number];

export const ACTION_IDS = [
    'enter', 'open', 'code', 'who', 'review', 'run', 'publish', 'chat', 'answer', 'follow', 'pause', 'turnLeft', 'turnRight', 'remove', ...OBJECT_ACTIONS,
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** What an owning layer says about its object: its key, kind and name, and the handlers only it can run (Run, Turn, Move…). */
export interface HandleTag {
    key: string;
    kind: InteractKind;
    name: string;
    /** Per-action handlers; one here wins over the shell's default route. */
    actions?: Partial<Record<ActionId, () => void>>;
    /** Design mode: moves the object to ground point (x, z). Present ⇒ the object gets a drag grip. */
    move?: (x: number, z: number) => void;
    /** Design mode: a drag starts (pointer down on the grip). A layer that previews a drag drops any drag left mid-way here. */
    moveStart?: () => void;
    /** Design mode: the drag that `move` followed is put down (pointer up). A layer that previews a drag commits it here. */
    moveEnd?: () => void;
    /** Design mode: the drag is called off (pointer cancel, a lost capture): nothing is written. A previewing layer drops its preview. */
    moveCancel?: () => void;
    /** Design mode: the world height (y) of the floor the object moves on; a drag picks its ground point on that plane. Absent ⇒ 0. */
    moveHeight?: () => number;
    /** A run-able object that is running (the Run chip reads Stop). */
    running?: boolean;
    /** The place is highlighted (a stage halo pulses round it). */
    highlight?: boolean;
    /** Further places this one object stands for (the HQ's Room design, the board's Ideas): one Open chip each. */
    alsoOpens?: readonly { id: string; name: string }[];
    /** The pointer is on the object only within one of its group's own children, not anywhere in the box round them all. */
    apart?: true;
}

/** An agent's interaction key (the picked key `AgentFigures` rings). */
export function agentKey(id: string): string {
    return `agent:${id}`;
}

/** The `userData` field a tagged group carries. */
export const HANDLE_TAG = 'awHandle';

/** Spread on a group's `userData`: `<group userData={handleTag({ key, kind, name })}>`. */
export function handleTag(tag: HandleTag): { [HANDLE_TAG]: HandleTag } {
    return { [HANDLE_TAG]: tag };
}

export function readHandleTag(userData: Record<string, unknown> | undefined): HandleTag | null {
    const tag = userData?.[HANDLE_TAG] as HandleTag | undefined;
    return tag && typeof tag.key === 'string' && (INTERACT_KINDS as readonly string[]).includes(tag.kind) ? tag : null;
}

type Vec3 = readonly [number, number, number];

/** One interactive object on the stage this frame. */
export interface Target {
    key: string;
    kind: InteractKind;
    name: string;
    /** Where its select and default routes go: a stage mark, an agent of the crowd, a shell place, its own tag, or a floor of the building you are in (the elevator). */
    source: 'mark' | 'agent' | 'place' | 'tag' | 'floor';
    /** The mark key, agent id, place id or floor's layer id. */
    ref: string;
    /** Its box in world units (the hover rim) and the radius of its ground ring. */
    min: Vec3;
    max: Vec3;
    /** The boxes the pointer is on it in, all within the one above. Absent ⇒ that one. */
    boxes?: readonly { min: Vec3; max: Vec3 }[];
    radius: number;
    /** The stage slot it stands at (a mark, or an agent's focus): the existing nav centres it. -1 ⇒ none. */
    slot: number;
    /** An agent's open ask. */
    askId?: string;
    tag?: HandleTag;
    /** A place's name-plate anchor (world units, `PlaceAnchor.label`): its badge pins there, above the plate (`pinToPlates`). */
    pin?: Vec3;
    /** That plate's place (`PlaceAnchor.id`): the badge clears its measured height (`plateHeightOf`). */
    plate?: string;
}

/** The shell's existing paths an action routes through; an absent port hides its chips. */
export interface ActionPorts {
    /** Opens a shell place in the object panel (a world object's Open / Enter). */
    openPlace?(id: string): void;
    /** Goes inside a board object (the World's one way in). */
    interior?: { can(id: string): boolean; enter(id: string): void };
    /** A click on a place's object: opens it in the panel where the host opens places (`useWorldSite`), else only selects it. */
    pickPlace?(id: string): void;
    selectMark?(key: string): void;
    enterMark?(key: string): void;
    /** Takes the elevator to a floor of the building you are in (the stage's drill, the same path the elevator panel uses). */
    enterFloor?(layerId: string): void;
    choose?(tab: 'editor' | 'changes' | 'reviews'): void;
    selectAgent?(id: string): void;
    focusAsk?(id: string): void;
    /** The camera follows an agent's figure (the stage rig's `follow`); toggling the followed agent stops. */
    follow?: { following: string | null; toggle(agentId: string): void };
    /**
     * The host's Pause / Resume of an agent's run (the run store's `pauseRun` / `resumeRun`, held at its next step boundary).
     * Absent ⇒ no chip: a host passes it only where it can hold the run. `can`: this agent's run can be paused or resumed now.
     */
    pause?: AgentPausePort;
    /** What the host lets a person do to an object they placed (lock, hide, duplicate, copy, delete). Absent ⇒ no such chip. */
    object?: { actions(id: string): Partial<Record<ObjectAction, () => void>>; locked(id: string): boolean; /** Hidden, and on show only among the hidden ones. */ hidden?(id: string): boolean };
}

type CopyKey = keyof AgentWorldCopy;
type Route = (t: Target, p: ActionPorts) => (() => void) | null;

export interface ActionRow {
    label: CopyKey;
    /** The label and icon while the action is on (Stop, Following, Resume). */
    onLabel?: CopyKey;
    icon: IconName;
    onIcon?: IconName;
    on?: (t: Target, p: ActionPorts) => boolean;
    route: Route;
}

const none: Route = () => null;
/** Into the object where the host can show its inside. A piece whose own verb is to enter opens as it always did. */
const intoPlace: Route = (t, p) => (p.interior?.can(t.ref) ? () => p.interior!.enter(t.ref)
    : AFFORD[t.kind].verb === 'enter' && p.openPlace ? () => p.openPlace!(t.ref) : null);
const tab = (id: 'editor' | 'changes' | 'reviews'): Route => (_t, p) => (p.choose ? () => p.choose!(id) : null);
const isAgent = (t: Target) => t.source === 'agent';
/** An object chip: the host's own handler for this placed object. */
const onObject = (id: ObjectAction): Route => (t, p) => (t.source === 'place' && p.object?.actions(t.ref)[id]) || null;

/** ONE table of actions: every chip of every action bar is a row here. */
export const ACTIONS: Readonly<Record<ActionId, ActionRow>> = {
    enter: { label: 'actEnter', icon: 'enter', route: (t, p) => (t.source === 'mark' && p.enterMark ? () => p.enterMark!(t.ref)
        : t.source === 'place' ? intoPlace(t, p)
        : t.source === 'floor' && p.enterFloor ? () => p.enterFloor!(t.ref) : null) },
    open: { label: 'actOpen', icon: 'external-link', route: (t, p) => (t.source === 'place' && p.openPlace ? () => p.openPlace!(t.ref)
        : t.source === 'mark' && p.selectMark ? () => p.selectMark!(t.ref) : null) },
    code: { label: 'actCode', icon: 'code', route: tab('editor') },
    who: { label: 'actWho', icon: 'who-changed', route: tab('changes') },
    review: { label: 'actReview', icon: 'review', route: tab('reviews') },
    run: { label: 'actRun', onLabel: 'actStop', icon: 'play', onIcon: 'stop', on: (t) => !!t.tag?.running, route: none },
    publish: { label: 'actPublish', icon: 'publish-canvas', route: none },
    chat: { label: 'actChat', icon: 'message', route: (t, p) => (isAgent(t) && p.selectAgent ? () => p.selectAgent!(t.ref) : null) },
    answer: { label: 'actAnswer', icon: 'alert', route: (t, p) => (t.askId && p.focusAsk ? () => p.focusAsk!(t.askId!) : null) },
    follow: { label: 'actFollow', onLabel: 'actFollowing', icon: 'follow', on: (t, p) => p.follow?.following === t.ref,
        route: (t, p) => (isAgent(t) && p.follow ? () => p.follow!.toggle(t.ref) : null) },
    pause: { label: 'actPause', onLabel: 'actResume', icon: 'pause', onIcon: 'play', on: (t, p) => !!p.pause?.paused(t.ref),
        route: (t, p) => (isAgent(t) && p.pause?.can(t.ref) ? () => p.pause!.toggle(t.ref) : null) },
    turnLeft: { label: 'actTurnLeft', icon: 'rotate', route: none },
    turnRight: { label: 'actTurnRight', icon: 'rotate', route: none },
    remove: { label: 'actRemove', icon: 'trash', route: none },
    lock: { label: 'actLock', onLabel: 'actUnlock', icon: 'lock', on: (t, p) => !!p.object?.locked(t.ref), route: onObject('lock') },
    hide: { label: 'actHide', onLabel: 'actShow', icon: 'eye', on: (t, p) => !!p.object?.hidden?.(t.ref), route: onObject('hide') },
    duplicate: { label: 'actDuplicate', icon: 'density-expanded', route: onObject('duplicate') },
    copy: { label: 'actCopy', icon: 'copy', route: onObject('copy') },
    delete: { label: 'actDelete', icon: 'trash', route: onObject('delete') },
};

export interface Affordance {
    icon: IconName;
    verb: ActionId;
    bar: readonly ActionId[];
}

/** What each kind offers: its badge icon, its primary verb and the chips of its action bar (mockup M:2892-2903). */
export const AFFORD: Readonly<Record<InteractKind, Affordance>> = {
    building: { icon: 'review', verb: 'enter', bar: ['enter', 'code', 'who', 'review'] },
    room: { icon: 'enter', verb: 'enter', bar: ['enter', 'code', 'who'] },
    site: { icon: 'globe', verb: 'open', bar: ['run', 'open', 'enter', 'code', 'publish'] },
    app: { icon: 'apps', verb: 'open', bar: ['run', 'open', 'enter', 'code', 'publish'] },
    game: { icon: 'play', verb: 'open', bar: ['run', 'open', 'enter', 'publish'] },
    creation: { icon: 'sparkles', verb: 'open', bar: ['open', 'enter', 'publish'] },
    card: { icon: 'sticky-note', verb: 'open', bar: ['open', 'enter'] },
    kiosk: { icon: 'monitor', verb: 'open', bar: ['open', 'enter'] },
    door: { icon: 'enter', verb: 'open', bar: ['open', 'enter'] },
    elevator: { icon: 'arrow-up', verb: 'enter', bar: ['enter'] },
    agent: { icon: 'bot', verb: 'chat', bar: ['chat', 'follow', 'pause'] },
    ask: { icon: 'alert', verb: 'answer', bar: ['answer', 'chat', 'follow', 'pause'] },
    furniture: { icon: 'move', verb: 'turnRight', bar: ['enter', 'turnLeft', 'turnRight', 'remove'] },
    // A piece with others nested in it, outside Design mode: it can be gone into, nothing else.
    nested: { icon: 'enter', verb: 'enter', bar: ['enter'] },
    frame: { icon: 'maximize', verb: 'open', bar: ['open', 'enter'] },
    part: { icon: 'info', verb: 'open', bar: ['open'] },
    partRoom: { icon: 'enter', verb: 'enter', bar: ['enter'] },
};

/** The action's runnable route for this target (its own handler first), or null when it has none here. */
export function routeOf(id: ActionId, t: Target, ports: ActionPorts): (() => void) | null {
    return t.tag?.actions?.[id] ?? ACTIONS[id].route(t, ports);
}

/** The chips of a target's action bar: its kind's, then what its host lets a person do to it, each only where it routes. */
export function barActions(t: Target, ports: ActionPorts): ActionId[] {
    return [...AFFORD[t.kind].bar, ...OBJECT_ACTIONS].filter((id) => routeOf(id, t, ports) !== null);
}

export function actionOn(id: ActionId, t: Target, ports: ActionPorts): boolean {
    return ACTIONS[id].on?.(t, ports) ?? false;
}

export function actionLabel(id: ActionId, t: Target, ports: ActionPorts, copy: AgentWorldCopy): string {
    const row = ACTIONS[id];
    return copy[actionOn(id, t, ports) && row.onLabel ? row.onLabel : row.label] as string;
}

export function actionIcon(id: ActionId, t: Target, ports: ActionPorts): IconName {
    const row = ACTIONS[id];
    return actionOn(id, t, ports) && row.onIcon ? row.onIcon : row.icon;
}

/** The primary verb's label (the badge's text, the tooltip's line). */
export function verbLabel(t: Target, ports: ActionPorts, copy: AgentWorldCopy): string {
    return actionLabel(AFFORD[t.kind].verb, t, ports, copy);
}
