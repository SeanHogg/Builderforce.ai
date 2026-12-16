import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { askCards, chatEyes, setChatVisible, type AskDecision, type WorldActivityState } from '@builderforce/agent-world/stage';
import { activityAgents, agentPausePort, type WorldActivity } from './worldActivity';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldTab } from './agentWorldTypes';
import { WorldAskCard } from './WorldAskCard';
import { agentSwatch } from './agentColours';
import { readRaw, remember, SHELL_KEYS } from './shellStorage';

/** Hidden chats, remembered for the tab's session. */
function readHidden(): ReadonlySet<string> {
    const raw = readRaw(SHELL_KEYS.hiddenChats);
    if (!raw) return new Set();
    try {
        const ids: unknown = JSON.parse(raw);
        return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
    } catch {
        // error-logging: a corrupt stored value only loses the remembered hidden chats; every chat shows again
        return new Set();
    }
}

interface Inputs {
    world: WorldActivityState | undefined; copy: AgentWorldCopy; tab: AgentWorldTab; open: boolean;
    live: boolean; choose(tab: AgentWorldTab): void; onAnswer: ((decision: AskDecision) => Promise<void>) | undefined;
    chats: readonly (AgentWorldRow & { watching?: boolean })[];
    listed: readonly string[] | undefined;
    /** The host's Pause / Resume of an agent's run; absent ⇒ the world offers no Pause. */
    onPause?: ((agentId: string, paused: boolean) => void) | undefined;
    canPause?: ((agentId: string) => boolean) | undefined;
}

export function useWorldActivity({ world, copy, tab, open, live, choose, onAnswer, chats, listed, onPause, canPause }: Inputs) {
    const [hidden, setHidden] = useState<ReadonlySet<string>>(readHidden);
    useEffect(() => remember(SHELL_KEYS.hiddenChats, JSON.stringify([...hidden])), [hidden]);
    const [focus, setFocus] = useState<string>();
    const [selected, setSelected] = useState<string>();
    const [askId, setAskId] = useState<string>();
    const [stageCount, setStageCount] = useState(0);
    const [stageChecked, setStageChecked] = useState(false);
    // A supplied stage registers in its layout effect, before an empty lot may allocate a renderer.
    useEffect(() => setStageChecked(true), []);
    const pending = useRef(new Map<string, Promise<void>>());
    const registerStage = useCallback(() => {
        setStageCount(count => count + 1);
        return () => setStageCount(count => count - 1);
    }, []);
    const agents = useMemo(() => world ? activityAgents(world) : [], [world]);
    // A hidden chat's agents leave the stage, but their asks stay in Needs you, marked "hidden in the world".
    const omitted = useMemo(() => new Set(agents.filter(agent => agent.chatId && hidden.has(agent.chatId)).map(agent => agent.id)), [agents, hidden]);
    const allAsks = useMemo(() => world?.asks ?? [], [world]);
    const hiddenAsks = useMemo(() => new Set(allAsks.filter(ask => omitted.has(ask.agentId)).map(ask => ask.id)), [allAsks, omitted]);
    const panelOpen = open && tab === 'needsYou';
    const active = allAsks.some(ask => ask.id === askId) ? askId : panelOpen ? allAsks[0]?.id : undefined;
    useEffect(() => { if (panelOpen && active) setAskId(active); }, [panelOpen, active]);
    const listCards = useMemo(() => askCards(allAsks, active, panelOpen), [allAsks, active, panelOpen]);
    const cards = useMemo(() => listCards.filter(card => !hiddenAsks.has(card.id)), [listCards, hiddenAsks]);
    const answer = useCallback((decision: AskDecision) => {
        const previous = pending.current.get(decision.askId);
        if (previous) return previous;
        if (!onAnswer || !live || !world?.asks.some(ask => ask.id === decision.askId)) return Promise.resolve();
        const promise = Promise.resolve().then(() => onAnswer(decision)).finally(() => pending.current.delete(decision.askId));
        pending.current.set(decision.askId, promise);
        return promise;
    }, [world, live, onAnswer]);
    const selectAgent = useCallback((id: string) => { setSelected(id); choose('agents'); }, [choose]);
    // Only a live world pauses: a replayed one shows what was, and its agents' runs are not there to hold.
    const pause = useMemo(() => (live && onPause ? agentPausePort(agents, onPause, canPause) : undefined), [live, onPause, canPause, agents]);
    const activity = useMemo<WorldActivity | null>(() => world ? { agents, cards, copy, focusedChat: focus, hiddenChats: hidden,
        focusAsk: setAskId, selectAgent, registerStage, onAnswer: live && onAnswer ? answer : undefined, ...(pause ? { pause } : {}) } : null,
        [world, agents, cards, copy, focus, hidden, selectAgent, registerStage, live, onAnswer, answer, pause]);
    const chatRows = new Map<string, string>();
    for (const row of chats) {
        const match = agents.find(agent => agent.chatId === row.id || agent.chatId === 'chat:' + row.id);
        chatRows.set(match?.chatId ?? row.id, row.title);
    }
    for (const agent of agents) if (agent.chatId && !chatRows.has(agent.chatId)) {
        const root = agents.find(candidate => candidate.id === agent.chatId);
        chatRows.set(agent.chatId, root?.name ?? root?.role ?? agent.chatId);
    }
    const listedIds = new Set(listed);
    const roster = world?.agents.filter(agent => !listedIds.has(agent.id)) ?? [];
    const panels = activity ? {
        ...(allAsks.length ? { needsYou: <div className="aw-ask-list">{listCards.map(card => <div key={card.id} className="aw-needs-row" data-hidden-in-world={hiddenAsks.has(card.id) || undefined}>
            {/* The row's kind glyph (? a question, ! an approval) and the asking agent's colour (mockup M:100-112). */}
            <span className="aw-needs-row__mark" aria-hidden="true"><b data-tone={card.kind}>{card.kind === 'approval' ? '!' : '?'}</b><i className="aw-swatch" style={agentSwatch(card.agentId)} /></span>
            {card.presentation === 'panel' ? <WorldAskCard card={card} activity={activity} />
                : <button className="aw-btn" type="button" onClick={() => setAskId(card.id)}>{card.question}</button>}
            {hiddenAsks.has(card.id) ? <small className="aw-muted">{copy.hiddenInWorld}</small> : null}
        </div>)}</div> } : {}),
        ...(chatRows.size ? { chats: <div className="aw-activity-list">{chatEyes([...chatRows.keys()], hidden).map(eye => {
            const label = chatRows.get(eye.chatId)!;
            const lead = agents.find(agent => agent.id === eye.chatId);
            return <div key={eye.chatId}>
                {/* The chat's lead colour and its run state (mockup M:117-146). */}
                <i className="aw-swatch" style={agentSwatch(eye.chatId)} data-state={lead?.waiting ? 'waiting' : lead?.paused ? 'paused' : lead?.state ?? 'idle'} aria-hidden="true" />
                <button type="button" className="aw-btn" aria-pressed={focus === eye.chatId} aria-label={copy.focusChat + ' ' + label}
                    onClick={() => setFocus(value => value === eye.chatId ? undefined : eye.chatId)}>{label}</button>
                <button type="button" className="aw-btn" aria-pressed={eye.visible} aria-label={(eye.visible ? copy.hideChat : copy.showChat) + ' ' + label}
                    onClick={() => {
                        setHidden(current => setChatVisible(current, eye.chatId, !eye.visible));
                        if (eye.visible) setFocus(value => value === eye.chatId ? undefined : value);
                    }}>{eye.visible ? copy.hideChat : copy.showChat}</button>
            </div>;
        })}{focus && <button type="button" className="aw-btn" onClick={() => setFocus(undefined)}>{copy.backToAllChats}</button>}</div> } : {}),
        ...(roster.length ? { agents: <ul className="aw-rows">{roster.map(agent => <li key={agent.id}>
            <button type="button" className="aw-btn" aria-pressed={selected === agent.id} onClick={() => setSelected(agent.id)}>{agent.name ?? agent.role}</button>
            {selected === agent.id && <small>{[agent.task, agent.tool, agent.focus].filter(Boolean).join(' · ')}</small>}
        </li>)}</ul> } : {}),
    } : {};
    const overlay = cards.find(card => card.presentation === 'overlay');
    const clearFocus = useCallback(() => setFocus(undefined), []);
    const focused = focus ? { name: chatRows.get(focus) ?? focus, clear: clearFocus } : null;
    return { activity, panels, focus: focused, needsLot: stageChecked && stageCount === 0, overlay: activity && overlay
        ? <div className="aw-ask-overlay"><WorldAskCard key={overlay.id} card={overlay} activity={activity} /></div> : null };
}
