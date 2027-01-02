import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ANCHOR_OFFSET, CROWD_COLUMNS, CROWD_SPACING, PLATE_LIMIT, agentLayerFrame, firstWord, focusText, packPlates, visibleAgents,
    type AskCard, type LayerAgent, type PackItem, type PackMemory, type ScreenBox, type SlotPosition, type WorldAgent } from '@builderforce/agent-world/stage';
import type { WorldActivity } from '../../viewSpec/worldActivity';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import { WorldAskCard } from '../../viewSpec/WorldAskCard';
import { agentSwatch } from '../../viewSpec/agentColours';
import { pathOf } from '../../graphModel';
import type { Placement } from '../types';
import type { StageBus } from '../anchor/stageBus';
import { slotTopY } from '../anchor/useSlotAnchor';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { placementCamera } from '@builderforce/stage3d/kit';
import { cameraDistance, ZOOM_BANDS } from '../world/signs/keepOnStage';
import { isOffStage, pinAsk, type StagePoint } from './askPinning';
import { SpeechBubble, useSpeechBubbles } from './SpeechBubbles';
import { figureAt, figureWalkers } from './figureMotion';
import { agentKey } from '../interaction/affordances';
import { useWorldSelected } from '../interaction/worldSelection';
import { ChromeRectCache } from './chromeRects';
import { placeSlots } from './placeSlots';
import { sendLeadsHome } from './townLeads';
import type { AgentPlaces } from './agentPlaces';
import '../world/worldOverlays.css';

const noProjection = new Map<string, { x: number; y: number }>();

/**
 * Where every agent stands: at its focus's mark (a file, a symbol), else on the city at the door of the world place it works
 * at (`placeSlots`), else in an HQ seat (`places.seats`), else the crowd (mockup `targetFor`, M:1860-1890). `places` are the
 * host's world places (`useAgentPlaces`); they apply on the city itself only, never inside a building.
 */
export function agentLayout(activity: WorldActivity, keys: readonly string[], placement: Placement, bus: StageBus, places?: AgentPlaces | null) {
    const shown = visibleAgents(activity.agents, activity.hiddenChats);
    const focused = new Set<string>();
    for (const agent of shown) if (agent.focus) focused.add(agent.focus);
    const slots: SlotPosition[] = [];
    const addFocus = (id: string | undefined, i: number) => {
        if (!id || !focused.delete(id)) return;
        const door = placement.agentDoors?.[i];
        slots.push(door ? { id, x: door[0], y: door[1] * bus.extrudeScale(), z: door[2] }
            : { id, x: placement.position[i * 3]!, y: slotTopY(bus, placement, i), z: placement.position[i * 3 + 2]! });
    };
    // The first matching mark wins. Stop even on a very large project once every visible focus has a slot.
    const limit = Math.min(keys.length, placement.scale.length);
    for (let i = 0; focused.size && i < limit; i++) {
        const key = keys[i]!;
        addFocus(key, i);
        if (focused.size && key.startsWith('node:')) {
            const ref = key.slice(5);
            addFocus(ref, i);
            if (focused.size) addFocus(pathOf(ref), i);
        }
    }
    const target = placement.rig.home.target;
    const world = placementCamera(placement) === 'world';
    const unit = world ? U : Math.max(1, Math.min(U, Math.max(placement.bounds.max[0] - placement.bounds.min[0], placement.bounds.max[2] - placement.bounds.min[2]) / 75));
    // `worldLevel`: the city itself, not a building's interior under the world camera (a review crew walks in at the gate only there).
    const worldLevel = world && placement.level?.level === 'world';
    const ground = Math.max(0, placement.bounds.min[1]);
    // A focus no mark stands for may be a world place (a build's kiosk, the terminal): its agents stand at that place's door.
    if (worldLevel && places && focused.size) slots.push(...placeSlots(places.spots, focused, unit, ground, places.hq));
    // Or a piece of the HQ room bound to somebody: they stand at it.
    if (worldLevel && focused.size) for (const stand of places?.pieces ?? []) if (focused.has(stand.id)) slots.push(stand);
    // A lead that works on nothing stands beside the town it leads. Its plate and its own facts stay as they are.
    const homes = worldLevel ? places?.leads ?? [] : [];
    slots.push(...homes);
    const agents = sendLeadsHome(activity.agents, homes);
    const slotIds = new Set(slots.map(slot => slot.id));
    const count = visibleAgents(agents, activity.hiddenChats).filter(a => !a.focus || !slotIds.has(a.focus)).length;
    // On the city the crowd gathers where the HQ stands.
    const middle = worldLevel ? places?.hq ?? { x: 0, z: 0 } : { x: target[0], z: target[2] };
    const crowd = { origin: { x: middle.x - (Math.max(1, Math.min(CROWD_COLUMNS, count)) - 1) * unit * CROWD_SPACING / 2, y: ground, z: middle.z },
        spacing: CROWD_SPACING * unit, anchorOffset: { x: ANCHOR_OFFSET.x * unit, y: ANCHOR_OFFSET.y * unit, z: ANCHOR_OFFSET.z * unit },
        // An agent with nowhere to work sits in the HQ (M:1887-1889) before the crowd grid fills.
        ...(worldLevel && places?.seats.length ? { seats: places.seats } : {}) };
    const frame = agentLayerFrame({ agents, slots, projected: noProjection, hiddenChats: activity.hiddenChats,
        ...(activity.focusedChat ? { focusedChatId: activity.focusedChat } : {}), crowd });
    return { shown, frame, unit, world, worldLevel };
}
export type ActivityLayout = ReturnType<typeof agentLayout>;

/**
 * What a plate reads of an agent: the layer's facts plus the work facts the activity carries through (`activityAgents`).
 * A `person` is someone in the room rather than an agent (dotted plate); `you` is the person viewing.
 */
export type PlateAgent = LayerAgent & Partial<Pick<WorldAgent, 'lead' | 'task' | 'tool' | 'said' | 'source' | 'state' | 'department' | 'parentId'>>
    & { person?: boolean; you?: boolean };

const HOST_COPY: Partial<Record<NonNullable<PlateAgent['source']>, keyof AgentWorldCopy>> = { chat: 'plateHostChat', acp: 'plateHostAcp', workforce: 'plateHostWorkforce' };

/**
 * The plate's lines (mockup M:3703-3707): name, tag (role in a department, else the host; a person is "you" or "here"), the
 * LEAD line (the lead of the focused chat reads "IN THIS CHAT", which a host may word as its own chat) and the action line.
 */
export function plateLines(agent: PlateAgent, copy: AgentWorldCopy, ask: AskCard | undefined, focusedChat?: string) {
    const name = agent.name ?? agent.role;
    if (agent.person) return { name, chip: agent.you ? copy.plateYou : copy.plateHere, lead: undefined, action: undefined, state: 'idle' };
    const host = agent.source ? HOST_COPY[agent.source] : undefined;
    const chip = agent.parentId ? undefined : agent.department ? agent.role : host ? copy[host] : undefined;
    const active = !!focusedChat && agent.chatId === focusedChat;
    const lead = agent.lead && !agent.parentId ? [active ? copy.plateActiveChat : copy.plateLead, agent.task].filter(Boolean).join(' · ') : undefined;
    // An agent whose ask is on show says nothing more on its plate: the question is not repeated.
    // Held by a Pause: the plate says so (a waiting ask still comes first: a person is needed before anything resumes).
    const paused = agent.paused === true && !agent.waiting;
    const action = ask ? undefined : agent.waiting ? copy.tabNeedsYou : paused ? copy.platePaused : [agent.tool, focusText(agent.focus)].filter(Boolean).join(' ') || undefined;
    return { name, chip, lead, action, state: agent.waiting ? 'waiting' : paused ? 'paused' : agent.state ?? 'idle' };
}

/**
 * An agent's tag: glass plate, its colour on the left, a status dot, name, tag, LEAD line and what it is doing. The picked
 * agent's plate is ringed in its colour (`aria-pressed`, mockup M:179); a person's plate has a dotted edge (M:187).
 */
export function AgentPlate({ agent, copy, ask, selected, focusedChat, onSelect }: {
    agent: PlateAgent; copy: AgentWorldCopy; ask?: AskCard; selected?: boolean; focusedChat?: string; onSelect(): void;
}) {
    const lines = plateLines(agent, copy, ask, focusedChat);
    const described = useId();
    const colour = agent.person ? undefined : agentSwatch(agent);
    return <button type="button" className="aw-plate" data-state={lines.state} data-sub={agent.parentId ? '' : undefined} data-waiting={agent.waiting ? '' : undefined}
        data-person={agent.person ? '' : undefined} data-you={agent.you ? '' : undefined} aria-pressed={selected ?? false} style={colour} aria-label={lines.name} aria-describedby={lines.lead || lines.action ? described : undefined} onClick={onSelect}>
        <span className="aw-plate__t"><span className="aw-plate__st" aria-hidden="true" /><b>{lines.name}</b>{lines.chip ? <span className="aw-plate__tag">{lines.chip}</span> : null}</span>
        <span id={described} className="aw-plate__more">
            {lines.lead ? <span className="aw-plate__lead">{lines.lead}</span> : null}
            {lines.action ? <span className="aw-plate__act">{lines.action}</span> : null}
        </span>
        <span className="aw-plate__dotname" aria-hidden="true">{firstWord(lines.name)}</span>
    </button>;
}

/** A stage narrower than this shows every ask in the world as a pill (mockup askMode: max-width 760px). */
const ASK_PILL_STAGE_PX = 760;

const place = (el: HTMLElement, x: number, y: number) => {
    const left = Math.round(x) + 'px', top = Math.round(y) + 'px';
    if (el.style.left !== left) el.style.left = left;
    if (el.style.top !== top) el.style.top = top;
};

/** Match the first agent-level card, in inbox order, without scanning the inbox for each figure. */
export function firstAgentCards(cards: readonly AskCard[]): Map<string, AskCard> {
    const byAgent = new Map<string, AskCard>();
    for (const card of cards) {
        if (card.presentation === 'agent' && !byAgent.has(card.agentId)) byAgent.set(card.agentId, card);
    }
    return byAgent;
}

interface PlateSlot {
    slot: HTMLElement;
    plate: HTMLElement;
    ask: HTMLElement | null;
    bubble: HTMLElement | null;
    index: number;
}

/** React owns one slot per shown agent, in roster order. Keep DOM reads out of the animation loop. */
function refreshSlots(root: HTMLElement, slots: Map<string, PlateSlot>, memory: Map<string, PackMemory>) {
    slots.clear();
    let index = 0;
    for (const slot of root.children as HTMLCollectionOf<HTMLElement>) {
        const id = slot.dataset.agent, plate = slot.querySelector<HTMLElement>('.aw-plate');
        if (id !== undefined && plate) slots.set(id, { slot, plate, index,
            ask: slot.querySelector<HTMLElement>('.aw-askov'), bubble: slot.querySelector<HTMLElement>('.aw-bubble') });
        index++;
    }
    for (const id of memory.keys()) if (!slots.has(id)) memory.delete(id);
}

/**
 * The agents' DOM overlays, placed every frame: each plate with its ask card (or, when it has none, a speech bubble) packed
 * above its figure (`packPlates`), and an ask whose agent is off the stage pinned to the nearest edge (`pinAsk`).
 */
export function AgentPlates({ activity, layout, bus }: { activity: WorldActivity; layout: ActivityLayout; bus: StageBus }) {
    const container = useRef<HTMLDivElement>(null);
    const [memory] = useState(() => new Map<string, PackMemory>());
    const [slots] = useState(() => new Map<string, PlateSlot>());
    const [points] = useState(() => ({ head: new Float64Array(2), foot: new Float64Array(2) }));
    const last = useRef(0);
    // The chrome's boxes: measured when the projection changes (or the chrome resizes, or the plates re-render), not every frame.
    const [chrome] = useState(() => new ChromeRectCache());
    useEffect(() => () => chrome.dispose(), [chrome]);
    const [narrow, setNarrow] = useState(false);
    const speaking = useSpeechBubbles(layout.shown as readonly PlateAgent[]);
    const selected = useWorldSelected(bus);
    const asks = useMemo(() => firstAgentCards(activity.cards), [activity.cards]);
    useLayoutEffect(() => {
        if (container.current) refreshSlots(container.current, slots, memory);
    }, [layout.shown, asks, speaking, slots, memory]);
    useLayoutEffect(() => chrome.invalidate());
    const move = useCallback(() => {
        const projector = bus.projector, root = container.current;
        if (!root || !projector) return;
        const stage = { width: projector.width, height: projector.height };
        const pill = stage.width > 0 && stage.width < ASK_PILL_STAGE_PX;
        if (pill !== narrow) setNarrow(pill);
        const far = cameraDistance(projector) > ZOOM_BANDS.far;
        const now = performance.now(), dt = Math.min(.1, last.current ? (now - last.current) / 1000 : 1);
        last.current = now;
        const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        const occupied: ScreenBox[] = [...chrome.get(root, projector.key)], items: PackItem[] = [];
        const { head, foot } = points, walkers = figureWalkers(bus);
        layout.frame.poses.forEach(pose => {
            const part = slots.get(pose.agentId);
            if (!part) return;
            const { slot, plate, ask, bubble, index: i } = part;
            const agent = layout.shown[i] as PlateAgent | undefined;
            // Where the figure IS (its walker), not where the crowd sends it: the plate walks with it.
            const p = figureAt(walkers, pose.agentId, pose)!;
            const ok = projector.project(p.x, p.y + 2 * layout.unit, p.z, head) && projector.project(p.x, p.y, p.z, foot);
            const at: StagePoint = ok ? { x: head[0]!, y: head[1]!, ok } : { x: stage.width / 2, y: 0, ok: false };
            const off = isOffStage(at, ok ? foot[1]! : -1, stage);
            plate.hidden = off;
            if (far) plate.dataset.far = ''; else delete plate.dataset.far;
            if (bubble) bubble.hidden = off || !!ask;
            if (ask) {
                ask.hidden = false;
                if (off) {
                    delete ask.dataset.dir;
                    const pinned = pinAsk(at, { width: ask.offsetWidth, height: ask.offsetHeight }, stage);
                    ask.dataset.pin = pinned.pin;
                    ask.style.setProperty(pinned.pin === 'top' || pinned.pin === 'bottom' ? '--ax' : '--ay', pinned.arrow + 'px');
                    place(ask, pinned.x, pinned.y);
                    // An ask pinned to the edge keeps its spot: plates pack around it.
                    occupied.push({ x0: pinned.x - ask.offsetWidth / 2, x1: pinned.x + ask.offsetWidth / 2, y0: pinned.y - ask.offsetHeight, y1: pinned.y });
                } else delete ask.dataset.pin;
            }
            slot.hidden = off && !ask;
            if (off) return;
            const extra = ask ?? (bubble && !bubble.hidden ? bubble : null);
            const dim = layout.frame.dim[i]?.opacity ?? 1;
            items.push({ id: pose.agentId, ax: at.x, ay: at.y, fy: foot[1]!, pw: plate.offsetWidth, ph: plate.offsetHeight,
                ew: extra?.offsetWidth ?? 0, eh: extra?.offsetHeight ?? 0, extra: !!extra, depth: -foot[1]!,
                rank: (agent?.waiting ? 3 : 0) + (agent?.lead ? 1 : 0) + (ask ? 8 : 0) + (activity.focusedChat && agent?.chatId === activity.focusedChat ? 2 : 0) - (dim < 1 ? 16 : 0) });
        });
        let settling = false;
        for (const packed of packPlates(items, stage, occupied, memory, { now, ease: reduced ? 1 : 1 - Math.exp(-dt * 12), limit: PLATE_LIMIT })) {
            const { plate, ask, bubble } = slots.get(packed.id)!;
            const extra = ask ?? bubble;
            settling ||= Math.abs((memory.get(packed.id)?.dy ?? packed.memory.dy ?? 0) - (packed.memory.dy ?? 0)) > .5;
            memory.set(packed.id, packed.memory);
            place(plate, packed.left, packed.top);
            plate.style.zIndex = String(packed.zIndex);
            plate.style.setProperty('--lead', packed.lead + 'px');
            if (packed.flip) plate.dataset.flip = ''; else delete plate.dataset.flip;
            if (packed.mode) plate.dataset.cpt = packed.mode; else delete plate.dataset.cpt;
            if (extra && packed.extra) {
                place(extra, packed.extra.left, packed.extra.top);
                extra.dataset.dir = packed.extra.dir;
                extra.style.setProperty('--ax', packed.extra.arrow + 'px');
                extra.style.zIndex = String(packed.zIndex);
            }
        }
        if (settling) bus.invalidate();
    }, [activity.focusedChat, layout, bus, narrow, chrome, memory, slots, points]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus, speaking, asks]);
    return <div ref={container} className="aw-agent-plates">{layout.shown.map((agent, i) => {
        const ask = asks.get(agent.id), said = speaking.get(agent.id);
        return <div key={agent.id} className="aw-slot" data-agent={agent.id} style={{ opacity: layout.frame.dim[i]!.opacity }} hidden>
            <AgentPlate agent={agent as PlateAgent} copy={activity.copy} ask={ask} selected={selected === agentKey(agent.id)}
                focusedChat={activity.focusedChat} onSelect={() => activity.selectAgent(agent.id)} />
            {ask ? <div className="aw-askov" data-tone={ask.kind} hidden>
                <WorldAskCard card={ask} activity={activity} variant={ask.form === 'pill' || narrow || !layout.world ? 'pill' : 'compact'} />
            </div> : said ? <SpeechBubble text={said} /> : null}
        </div>;
    })}</div>;
}
