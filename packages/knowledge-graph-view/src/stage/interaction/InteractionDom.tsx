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

/** The picked object: the one of the roster, where it stands this frame, and whether it has a bar and that bar takes the keyboard. */
function usePicked({ picked, roster, live, focus, mode }: InteractionDomProps, use: GroundUse | null) {
    const key = picked?.key ?? null;
    const target = roster.find((t) => t.key === key) ?? null;
    // In Design only a piece has a bar (its Turn / Remove); walking shows none, and nor does a tool in hand.
    const hasBar = !use && mode !== 'walk' && (mode !== 'design' || target?.kind === 'furniture');
    // The tool is put away while the keyboard is on the picked object's badge, which gives way to the bar: the bar takes it.
    const used = useRef(use);
    useEffect(() => { used.current = use; });
    const fromBadge = !!used.current && !use && key !== null && focus === key;
    return {
        key, target, barTarget: hasBar ? target : null, focusFirst: picked?.how === 'key' || fromBadge,
        live: () => live().find((t) => t.key === key) ?? null,
    };
}

export function InteractionDom(p: InteractionDomProps) {
    const root = useRef<HTMLDivElement>(null);
    const use = p.use ?? null;
    const walking = p.mode === 'walk', gripping = p.mode === 'design' && !use;
    const picked = usePicked(p, use);
    const { barTarget } = picked;
    // The object under the pointer shows its badge. While its bar steps aside for a tool, the picked object's comes first: it is where the keyboard goes.
    const asked = new Set([p.over, p.focus, p.hover?.key, use && picked.key].filter((k): k is string => !!k));
    const kept = useFocusKept(root, !!use);

    // Esc on the bar lets go, and focus returns to the object's badge.
    const close = () => {
        p.onClear();
        if (picked.key) focusBadge(root.current, picked.key);
    };

    return <div ref={root} className="aw-interaction__layer" data-mode={p.mode} {...kept}>
        <Handles bus={p.bus} copy={p.copy} ports={p.ports} targets={p.roster} live={p.live} picked={picked.key} asked={asked} use={use}
            hidden={p.mode !== 'look'} onPick={p.onPick} onOver={p.onOver} onFocusKey={p.onFocusKey} onClear={close} />
        {p.hover && !walking && p.hover.key !== barTarget?.key
            ? <WorldTooltip bus={p.bus} copy={p.copy} ports={p.ports} target={p.hover} pointer={p.focus === p.hover.key ? () => null : p.pointer} /> : null}
        {barTarget ? <ActionBar bus={p.bus} copy={p.copy} ports={p.ports} target={barTarget} live={picked.live}
            focusFirst={picked.focusFirst} onClose={close} /> : null}
        <DesignGrips bus={p.bus} copy={p.copy} ports={p.ports} targets={p.roster} live={p.live} designing={gripping}
            picked={gripping ? picked.target : null} groundAt={p.groundAt} onPick={p.onPick} />
    </div>;
}
