/**
 * CHIP labels (the design's `.lb`): the perspective Map's names as screen-facing DOM chips — panel background, 1px border,
 * mono 11.5px, padding 1px 6px, radius 3 — projected above each mark's top. Inverted (text background, page-colour text,
 * weight 600) when selected; a warn border when risky. Every frame the stage's camera projection (`bus.onFrame`) moves each chip
 * with one style write — no React commit — and clamps it inside the stage box. Clicking a chip selects its mark; a double
 * click goes inside it. Hidden while the marks tween (a chip would sit where they were).
 */

import { memo, useEffect, useRef, type CSSProperties } from 'react';
import type { PlacedChip } from '../kit/labels/runs';
import type { Projector } from '../kit/projector';

/** What a chip layer reads from the stage's bus: the camera projection each frame, and the live slot keys. */
export interface ChipBus {
    readonly projector: Projector | null;
    readonly keys: readonly string[];
    slotOf(key: string | null): number;
    onFrame(fn: (projector: Projector) => void): () => void;
}

/** The chip's colours and font as CSS values the host resolves (tokens, never literals). */
export interface ChipTheme { font: string; text: string; panel: string; bg: string; muted: string; border: string; warn: string }

export interface ChipLayerProps {
    bus: ChipBus;
    theme: ChipTheme;
    chips: readonly PlacedChip[];
    /** The selected mark's key (null: none). */
    selected: string | null;
    hidden: boolean;
    onSelect(key: string): void;
    onDrill?: ((key: string) => void) | undefined;
}

/** Px above the mark's top the chip floats, and the gutter kept from the stage edge. */
const RISE_PX = 8, GUTTER_PX = 2;
const DOUBLE_CLICK_MS = 280;

const LAYER: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 2 };

function chipStyle(theme: ChipTheme, risky: boolean, on: boolean, ghost: boolean): CSSProperties {
    return {
        position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap', pointerEvents: 'auto', cursor: 'pointer',
        fontFamily: theme.font, fontSize: 11.5, lineHeight: 1.35, padding: '1px 6px', borderRadius: 3, fontWeight: on ? 600 : 500,
        background: on ? theme.text : theme.panel,
        color: on ? theme.bg : ghost ? theme.muted : theme.text,
        opacity: ghost ? 0.62 : 1,
        border: `1px solid ${risky ? theme.warn : on ? theme.text : theme.border}`,
        visibility: 'hidden',
    };
}

export const ChipLayer = memo(function ChipLayer({ bus, theme, chips, selected, hidden, onSelect, onDrill }: ChipLayerProps) {
    const layer = useRef<HTMLDivElement>(null);
    const els = useRef<(HTMLButtonElement | null)[]>([]);
    const live = useRef({ chips, selected, hidden });
    live.current = { chips, selected, hidden };
    const out = useRef(new Float64Array(2));
    const pendingPick = useRef<ReturnType<typeof setTimeout> | null>(null);
    const cancelPick = () => {
        if (pendingPick.current !== null) clearTimeout(pendingPick.current);
        pendingPick.current = null;
    };
    useEffect(() => cancelPick, []);

    useEffect(() => {
        // Sizes and the box are read ONCE per chip set (and on a resize), never inside the frame loop: a read after the
        // previous chip's style write would force a layout per chip per frame.
        const sizes: [number, number][] = [];
        let W = 0, H = 0;
        const measure = (): void => {
            const box = layer.current;
            W = box?.clientWidth ?? 0; H = box?.clientHeight ?? 0;
            sizes.length = 0;
            for (const el of els.current) sizes.push(el ? [el.offsetWidth, el.offsetHeight] : [0, 0]);
        };
        measure();
        const resize = typeof ResizeObserver === 'undefined' || !layer.current ? null : new ResizeObserver(() => { measure(); move(); });
        if (resize && layer.current) resize.observe(layer.current);
        const move = (): void => {
            const box = layer.current, pr = bus.projector;
            if (!box || !pr) return;
            const { chips: list, hidden: off } = live.current;
            const selSlot = bus.slotOf(live.current.selected);
            const o = out.current;
            const occupied: { left: number; top: number; right: number; bottom: number }[] = [];
            list.forEach((c, i) => {
                const el = els.current[i];
                if (!el) return;
                if (off || !pr.project(c.position[0], c.position[1], c.position[2], o)
                    || o[0]! < 0 || o[0]! > W || o[1]! < 0 || o[1]! > H) { el.style.visibility = 'hidden'; return; }
                const [w, h] = sizes[i] ?? [0, 0];
                // Centred over the mark's top, floating RISE_PX above it, then kept inside the stage box.
                const x = Math.round(Math.min(Math.max(o[0]! - w / 2, GUTTER_PX), Math.max(GUTTER_PX, W - w - GUTTER_PX)));
                const y = Math.round(Math.min(Math.max(o[1]! - h - RISE_PX, GUTTER_PX), Math.max(GUTTER_PX, H - h - GUTTER_PX)));
                const overlaps = (left: number, top: number, right: number, bottom: number) => occupied.some((r) =>
                    left < r.right + 3 && right > r.left - 3 && top < r.bottom + 2 && bottom > r.top - 2);
                const rotate = overlaps(x, y, x + w, y + h);
                const rise = rotate ? Math.ceil(w * 0.53) : 0;
                const labelY = rotate ? Math.min(H - h, Math.max(y, rise + GUTTER_PX)) : y;
                let laneY = labelY;
                while (rotate && laneY + h < H && overlaps(x, laneY - rise, x + w, laneY + h)) laneY += h + 6;
                if (laneY + h > H && c.slot !== selSlot) { el.style.visibility = 'hidden'; return; }
                occupied.push({ left: x, top: laneY - rise, right: x + w, bottom: laneY + h });
                const pose = { left: `${x}px`, top: `${laneY}px`, transform: rotate ? 'rotate(-32deg)' : 'none', transformOrigin: 'left bottom' };
                Object.assign(el.style, pose);
                el.style.visibility = 'visible';
                const on = c.slot === selSlot;
                // A selection flip restyles (bolder) the one chip and re-reads its size: once per flip, not per frame.
                if (el.dataset.on !== String(on)) { el.dataset.on = String(on); Object.assign(el.style, chipStyle(theme, c.risky, on, c.ghost), pose, { visibility: 'visible' }); sizes[i] = [el.offsetWidth, el.offsetHeight]; }
            });
        };
        move();
        const off = bus.onFrame(move);
        return () => { off(); resize?.disconnect(); };
    }, [bus, theme, chips, hidden, selected]);

    return (
        <div ref={layer} data-stage-chips style={LAYER}>
            {chips.map((c, i) => {
                const key = bus.keys[c.slot] ?? '';
                return (
                    <button
                        key={`${c.slot}:${c.text}`} ref={(el) => { els.current[i] = el; }} type="button" tabIndex={-1} data-chip={key}
                        style={chipStyle(theme, c.risky, false, c.ghost)} title={c.title}
                        onPointerDownCapture={(event) => event.stopPropagation()}
                        onPointerUpCapture={(event) => event.stopPropagation()}
                        onClick={(event) => {
                            if (!key) return;
                            cancelPick();
                            if (!onDrill || event.detail === 0) { onSelect(key); return; }
                            // Wait before opening the selection card: it can cover the chip before the second click.
                            if (event.detail === 1) pendingPick.current = setTimeout(() => { pendingPick.current = null; onSelect(key); }, DOUBLE_CLICK_MS);
                        }}
                        onDoubleClickCapture={(event) => {
                            event.stopPropagation();
                            cancelPick();
                            if (key) onDrill?.(key);
                        }}
                    >
                        {c.text}
                    </button>
                );
            })}
        </div>
    );
});
