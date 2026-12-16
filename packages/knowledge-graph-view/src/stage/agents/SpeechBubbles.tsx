/**
 * Speech bubbles in the world (mockup M:189-191, M:3710-3714): what an agent just said shows above its plate for five
 * seconds, with a tail toward it (flipped when the plate packs below its figure). The bubble is positioned with the plate
 * by `AgentPlates`; this file decides WHICH agents have one and draws it.
 */

import { useEffect, useRef, useState } from 'react';

/** How long a line stays up, ms (mockup: 5 s). */
export const BUBBLE_MS = 5000;
/** What YOU just sent shows briefly, ms (mockup M:3711: 4 s, "a brief bubble, nothing more"). */
export const YOU_BUBBLE_MS = 4000;

/**
 * The agents speaking now: id → what they said. A line shows when an agent's `said` CHANGES while the world is on show
 * (what was already said when it opened is history, not speech), and clears {@link BUBBLE_MS} later ({@link YOU_BUBBLE_MS}
 * for the viewer's own figure, `you`).
 */
export function useSpeechBubbles(agents: readonly { id: string; said?: string; you?: boolean }[], holdMs = BUBBLE_MS): ReadonlyMap<string, string> {
    const heard = useRef<Map<string, string | undefined> | null>(null);
    const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    const [speaking, setSpeaking] = useState<ReadonlyMap<string, string>>(() => new Map());
    useEffect(() => {
        const first = heard.current === null, before = heard.current ?? new Map<string, string | undefined>();
        const now = new Map<string, string | undefined>();
        const fresh: [string, string, number][] = [];
        for (const agent of agents) {
            now.set(agent.id, agent.said);
            if (!first && agent.said && agent.said !== before.get(agent.id)) fresh.push([agent.id, agent.said, agent.you ? Math.min(holdMs, YOU_BUBBLE_MS) : holdMs]);
        }
        heard.current = now;
        if (!fresh.length) return;
        setSpeaking(current => new Map([...current, ...fresh.map(([id, text]) => [id, text] as const)]));
        for (const [id, text, hold] of fresh) {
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
            }, hold));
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
