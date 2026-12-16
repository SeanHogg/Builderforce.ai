/**
 * Design mode's in-world editing (mockup M:275, M:2960-2968, M:3097-3129): in Design only, a drag grip on every piece and
 * board card whose layer can move it (`HandleTag.move`), the move/rotate gizmo on the picked piece, and the picked piece's
 * keys — R turns it, Delete removes it — each through its own layer's handler. Outside Design there are no grips.
 */

import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import { Icon } from '@builderforce/design-system/react';
import { defaultIsTypingTarget as typing } from '@builderforce/stage3d/kit';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import { fillTemplate } from '../../template';
import type { StageBus } from '../anchor/stageBus';
import { paintCss } from '../overlay/OverlayLayer';
import { routeOf, type ActionPorts, type Target } from './affordances';
import type { PickHow } from './Handles';
import { screenOf, useStageFrame } from './project';
import { centreOf } from './targets';

/** The targets that get a grip: the ones their layer can move. */
export function gripTargets(targets: readonly Target[], designing: boolean): Target[] {
    return designing ? targets.filter((t) => !!t.tag?.move) : [];
}

/** The picked piece's key: R turns it right (Shift+R left), Delete or Backspace removes it. Null ⇒ not a design key. */
export function designKeyAction(key: string, shift: boolean): 'turnLeft' | 'turnRight' | 'remove' | null {
    if (key === 'r' || key === 'R') return shift ? 'turnLeft' : 'turnRight';
    return key === 'Delete' || key === 'Backspace' ? 'remove' : null;
}

export interface DesignGripsProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    targets: readonly Target[];
    live(): readonly Target[];
    designing: boolean;
    picked: Target | null;
    /** The ground point under a screen point (client px), or null. */
    groundAt(clientX: number, clientY: number, height?: number): [number, number] | null;
    onPick(t: Target, how: PickHow): void;
}

export function DesignGrips({ bus, copy, ports, targets, live, designing, picked, groundAt, onPick }: DesignGripsProps) {
    const grips = useMemo(() => gripTargets(targets, designing), [targets, designing]);
    const els = useRef(new Map<string, HTMLButtonElement>());

    useStageFrame(bus, (projector) => {
        const byKey = new Map(live().map((t) => [t.key, t]));
        for (const [key, el] of els.current) {
            const t = byKey.get(key), c = t ? centreOf(t) : null;
            const at = t && c ? screenOf(projector, [c[0], (t.min[1] + t.max[1]) / 2, c[1]]) : null;
            el.hidden = !at;
            if (!at) continue;
            el.style.left = `${Math.round(at.x)}px`;
            el.style.top = `${Math.round(at.y)}px`;
        }
    });

    // The picked piece's keys, while designing.
    useEffect(() => {
        if (!designing || !picked) return undefined;
        const onKey = (e: KeyboardEvent) => {
            if (typing(e.target)) return;
            const id = designKeyAction(e.key, e.shiftKey);
            const run = id ? routeOf(id, picked, ports) : null;
            if (!run) return;
            e.preventDefault();
            run();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [designing, picked, ports]);

    const drag = (e: ReactPointerEvent<HTMLButtonElement>, t: Target) => {
        const el = e.currentTarget;
        el.setPointerCapture?.(e.pointerId);
        t.tag?.moveStart?.();
        // The drag picks its ground point on the floor the piece stands on (the HQ floor is raised), not on y = 0.
        const height = t.tag?.moveHeight?.() ?? 0;
        const move = (m: PointerEvent) => { const p = groundAt(m.clientX, m.clientY, height); if (p) t.tag?.move?.(p[0], p[1]); };
        const off = () => {
            el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
        };
        // Put down: the drag is written. Called off (the browser took the pointer): the preview is dropped, nothing is written.
        const up = () => { off(); t.tag?.moveEnd?.(); };
        const cancel = () => { off(); t.tag?.moveCancel?.(); };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', cancel);
    };

    return <div className="aw-grips" data-testid="aw-grips">{grips.map((t) => {
        const label = fillTemplate(copy.gripLabel, { name: t.name });
        return <button key={t.key} type="button" className="aw-handle aw-grip" data-grip={t.key} data-m="icon" hidden
            aria-label={label} title={label} aria-pressed={picked?.key === t.key}
            ref={(el) => { if (el) els.current.set(t.key, el); else els.current.delete(t.key); }}
            onPointerDown={(e) => { onPick(t, 'pointer'); drag(e, t); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onPick(t, 'key'); } }}>
            <i><Icon name="move" size={13} /></i>
        </button>;
    })}</div>;
}

/**
 * The move/rotate gizmo on the picked piece (mockup `makeGizmo`): a ring and four arrows in the focus colour, drawn on top
 * (the picked piece's glow). `target` is read every frame: null outside Design or with no piece picked.
 */
export function DesignGizmo({ target, color }: { target: () => Target | null; color: string }) {
    const gizmo = useMemo(() => {
        const g = new Group(), m = new MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: DoubleSide });
        const ring = new Mesh(new TorusGeometry(1.25, 0.04, 8, 56), m);
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const shaft = new Mesh(new BoxGeometry(dx ? 0.7 : 0.05, 0.05, dz ? 0.7 : 0.05), m);
            shaft.position.set(dx * 1.75, 0, dz * 1.75);
            const tip = new Mesh(new ConeGeometry(0.14, 0.34, 12), m);
            tip.position.set(dx * 2.2, 0, dz * 2.2);
            tip.rotation.set(dz * Math.PI / 2, 0, -dx * Math.PI / 2);
            g.add(shaft, tip);
        }
        g.traverse((o) => { o.renderOrder = 998; });
        g.name = 'interaction:gizmo';
        return { g, m };
    }, []);
    useEffect(() => () => {
        gizmo.g.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
        gizmo.m.dispose();
    }, [gizmo]);
    paintCss(gizmo.m, color);
    useFrame(() => {
        const t = target();
        gizmo.g.visible = !!t;
        if (!t) return;
        const [x, z] = centreOf(t);
        gizmo.g.position.set(x, t.min[1] + 0.3, z);
        gizmo.g.scale.setScalar(Math.max(1, t.radius / 1.25));
    });
    return <primitive object={gizmo.g} />;
}
