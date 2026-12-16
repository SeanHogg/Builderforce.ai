/**
 * Speech bubbles in the world (mockup M:189-191, M:3710-3714): what an agent just said shows above its plate for five
 * seconds, with a tail toward it (flipped when the plate packs below its figure). The bubble is positioned with the plate
 * by `AgentPlates`; this file decides WHICH agents have one and draws it.
 */

import { useEffect, useRef, useState } from 'react';

/** How long a line stays up, ms (mockup: 5 s). */
export const BUBBLE_MS = 5000;

/**
 * The agents speaking now: id → what they said. A line shows when an agent's `said` CHANGES while the world is on show
 * (what was already said when it opened is history, not speech), and clears {@link BUBBLE_MS} later.
 */
export function useSpeechBubbles(agents: readonly { id: string; said?: string }[], holdMs = BUBBLE_MS): ReadonlyMap<string, string> {
    const heard = useRef<Map<string, string | undefined> | null>(null);
    const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    const [speaking, setSpeaking] = useState<ReadonlyMap<string, string>>(() => new Map());
    useEffect(() => {
        const first = heard.current === null, before = heard.current ?? new Map<string, string | undefined>();
        const now = new Map<string, string | undefined>();
        const fresh: [string, string][] = [];
        for (const agent of agents) {
            now.set(agent.id, agent.said);
            if (!first && agent.said && agent.said !== before.get(agent.id)) fresh.push([agent.id, agent.said]);
        }
        heard.current = now;
        if (!fresh.length) return;
        setSpeaking(current => new Map([...current, ...fresh]));
        for (const [id, text] of fresh) {
            const pending = timers.current.get(id);
            if (pending) clearTimeout(pending);
            timers.current.set(id, setTimeout(() => {
                timers.current.delete(id);
                setSpeaking(current => {
                    if (current.get(id) !== text) return current;
                    const next = new Map(current);
                    next.delete(id);
                    return next;
                });
            }, holdMs));
        }
    }, [agents, holdMs]);
    useEffect(() => {
        const pending = timers.current;
        return () => { for (const timer of pending.values()) clearTimeout(timer); pending.clear(); };
    }, []);
    return speaking;
}

/** One bubble. Hidden until the frame loop places it (`data-dir` says which way its tail points). */
export function SpeechBubble({ text }: { text: string }) {
    return <div className="aw-bubble" hidden>{text}</div>;
}
