/**
 * The interaction grammar's DOM half, rendered into the layer's own overlay root (`useOverlayRoot`): the handle badges,
 * the hover tooltip, the picked object's action bar and, in Design, the grips. Everything arrives as props (no context
 * crosses into this root).
 */

import { useEffect, useRef } from 'react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import type { StageBus } from '../anchor/stageBus';
import type { ActionPorts, Target } from './affordances';
import { ActionBar } from './ActionBar';
import { focusBadge, useFocusKept } from './badgeFocus';
import { DesignGrips } from './DesignGrips';
import type { GroundUse } from './groundUse';
import { Handles, type PickHow } from './Handles';
import { WorldTooltip } from './WorldTooltip';
import './interaction.css';

export interface InteractionDomProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    roster: readonly Target[];
    live(): readonly Target[];
    picked: { key: string; how: PickHow } | null;
    hover: Target | null;
    /** Badge hover and focus (the verb shows for them). */
    over: string | null;
    focus: string | null;
    mode: 'look' | 'walk' | 'design';
    /** A tool is in hand (the pen, or an object waiting for its spot): only the badges stay, and they let the pointer through. */
    use?: GroundUse | null;
    pointer(): { x: number; y: number } | null;
    groundAt(clientX: number, clientY: number, height?: number): [number, number] | null;
    onPick(t: Target, how: PickHow): void;
    onOver(key: string | null): void;
    onFocusKey(key: string | null): void;
    onClear(): void;
}

export function InteractionDom(p: InteractionDomProps) {
    const root = useRef<HTMLDivElement>(null);
    const use = p.use ?? null;
    const designing = p.mode === 'design', walking = p.mode === 'walk';
    const pickedTarget = p.picked ? p.roster.find((t) => t.key === p.picked!.key) ?? null : null;
    // In Design only a piece has a bar (its Turn / Remove); walking shows none, and nor does a tool in hand.
    const barTarget = pickedTarget && !use && !walking && (!designing || pickedTarget.kind === 'furniture') ? pickedTarget : null;
    // While its bar steps aside for a tool, the picked object's badge comes first: it is where the keyboard goes.
    const asked = new Set([p.over, p.focus, use && p.picked?.key].filter((k): k is string => !!k));
    const livePicked = () => (p.picked ? p.live().find((t) => t.key === p.picked!.key) ?? null : null);
    const kept = useFocusKept(root, !!use);
    // The tool is put away while the keyboard is on the picked object's badge, which gives way to the bar: the bar takes it.
    const used = useRef(use);
    useEffect(() => { used.current = use; });
    const fromBadge = !!used.current && !use && !!p.picked && p.focus === p.picked.key;

    // Esc on the bar lets go, and focus returns to the object's badge.
    const close = () => {
        const key = p.picked?.key;
        p.onClear();
        if (key) focusBadge(root.current, key);
    };

    return <div ref={root} className="aw-interaction__layer" data-mode={p.mode} {...kept}>
        <Handles bus={p.bus} copy={p.copy} ports={p.ports} targets={p.roster} live={p.live} picked={p.picked?.key ?? null} asked={asked} use={use}
            hidden={designing || walking} onPick={p.onPick} onOver={p.onOver} onFocusKey={p.onFocusKey} onClear={close} />
        {p.hover && !walking && p.hover.key !== barTarget?.key
            ? <WorldTooltip bus={p.bus} copy={p.copy} ports={p.ports} target={p.hover} pointer={p.focus === p.hover.key ? () => null : p.pointer} /> : null}
        {barTarget ? <ActionBar bus={p.bus} copy={p.copy} ports={p.ports} target={barTarget} live={livePicked}
            focusFirst={p.picked?.how === 'key' || fromBadge} onClose={close} /> : null}
        <DesignGrips bus={p.bus} copy={p.copy} ports={p.ports} targets={p.roster} live={p.live} designing={designing && !use}
            picked={designing && !use ? pickedTarget : null} groundAt={p.groundAt} onPick={p.onPick} />
    </div>;
}
