// @vitest-environment jsdom
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { StageBus } from '../anchor/stageBus';
import { INTERACT_KINDS, verbLabel, type ActionPorts, type Target } from './affordances';
import { ActionBar } from './ActionBar';
import { DesignGrips } from './DesignGrips';
import { Handles } from './Handles';
import { InteractionDom, type InteractionDomProps } from './InteractionDom';
import { enterMark, selectMark, selectedMark } from './markPort';
import { target } from './targetFixture';
import { WorldTooltip } from './WorldTooltip';
import { setWorldSelected, useWorldSelected } from './worldSelection';

/** 10 px per world unit, the origin at the stage's centre (800 × 600). */
const projector: Projector = {
    width: 800, height: 600, key: 'k', pxPerWorld: 10,
    project(x, y, z, out) { out[0] = 400 + x * 10; out[1] = 300 + z * 10 - y * 10; return true; },
} as Projector;

function fakeBus(proxyRoot: HTMLElement | null = null): StageBus {
    return { projector, proxyRoot, invalidate: () => {}, onFrame: () => () => true, onSettle: () => () => true } as unknown as StageBus;
}

/** One target per kind, spread over two rows so every badge has room. */
const EVERY_KIND: Target[] = INTERACT_KINDS.map((kind, i) =>
    target(kind, { key: `k-${kind}`, min: [(i % 7) * 10 - 32, 0, i < 7 ? -12 : 8], max: [(i % 7) * 10 - 30, 2, i < 7 ? -10 : 10] }));

const handleProps = (over: Partial<Parameters<typeof Handles>[0]> = {}) => ({
    bus: fakeBus(), copy, ports: {} as ActionPorts, targets: EVERY_KIND, live: () => EVERY_KIND, picked: null, asked: new Set<string>(), hidden: false,
    onPick: vi.fn(), onOver: vi.fn(), onFocusKey: vi.fn(), onClear: vi.fn(), ...over,
});

describe('the handle badges', () => {
    it('regression: every interactive kind gets a visible badge with its icon and how to use it', () => {
        const { container } = render(<Handles {...handleProps()} />);
        for (const t of EVERY_KIND) {
            const badge = container.querySelector<HTMLButtonElement>(`[data-handle="${t.key}"]`)!;
            expect(badge, t.kind).not.toBeNull();
            expect(badge.hidden, t.kind).toBe(false);
            expect(badge.dataset.kind).toBe(t.kind);
            expect(badge.querySelector('svg'), t.kind).not.toBeNull();
            expect(badge.getAttribute('aria-label')).toBe(`${t.name}: ${verbLabel(t, {}, copy)}`);
        }
    });

    it('regression: keyboard selection — Tab reaches a badge, Enter picks it, Esc lets go; the picked one gives way to its bar', () => {
        const props = handleProps();
        const { container, rerender } = render(<Handles {...props} />);
        const badge = container.querySelector<HTMLButtonElement>('[data-kind="kiosk"]')!;
        expect(badge.tabIndex).toBe(0);
        badge.focus();
        expect(props.onFocusKey).toHaveBeenCalledWith('k-kiosk');
        fireEvent.keyDown(badge, { key: 'Enter' });
        expect(props.onPick).toHaveBeenCalledWith(expect.objectContaining({ key: 'k-kiosk' }), 'key');
        fireEvent.keyDown(badge, { key: 'Escape' });
        expect(props.onClear).toHaveBeenCalled();
        rerender(<Handles {...props} picked="k-kiosk" />);
        expect(container.querySelector<HTMLButtonElement>('[data-kind="kiosk"]')!.hidden).toBe(true);
    });

    it('hides every badge while hidden (Walk and Design)', () => {
        const { container } = render(<Handles {...handleProps({ hidden: true })} />);
        expect([...container.querySelectorAll<HTMLButtonElement>('[data-handle]')].every((b) => b.hidden)).toBe(true);
    });
});

describe('the tooltip', () => {
    it('regression: hovering shows the name, the primary verb and "click for its actions" by the pointer', () => {
        const t = target('building', { name: 'api' });
        const { getByTestId } = render(<WorldTooltip bus={fakeBus()} copy={copy} ports={{}} target={t} pointer={() => ({ x: 100, y: 50 })} />);
        const tip = getByTestId('aw-tip');
        expect(tip.getAttribute('role')).toBe('tooltip');
        expect(tip.textContent).toContain('api');
        expect(tip.textContent).toContain(copy.actEnter);
        expect(tip.textContent).toContain(copy.handleHint);
        expect(tip.style.left).toBe('112px');
    });
});

describe('the action bar', () => {
    it('offers one further Open for each place a shared object also stands for, through the shell\'s open', () => {
        const openPlace = vi.fn();
        const t = target('door', { key: 'canvas:chat', source: 'place', ref: 'canvas:chat', tag: { key: 'canvas:chat', kind: 'door', name: 'Chat · Room design', alsoOpens: [{ id: 'canvas:room', name: 'Room design' }] } });
        const { container } = render(<ActionBar bus={fakeBus()} copy={copy} ports={{ openPlace }} target={t} live={() => t} focusFirst={false} onClose={vi.fn()} />);
        const chips = [...container.querySelectorAll<HTMLButtonElement>('[data-act="open"]')];
        expect(chips.map((chip) => chip.textContent)).toEqual([copy.actOpen, 'Room design']);
        fireEvent.click(chips[0]!);
        fireEvent.click(chips[1]!);
        expect(openPlace.mock.calls).toEqual([['canvas:chat'], ['canvas:room']]);
    });

    it('regression: the picked building\'s bar holds its routed chips, runs them, and Esc closes it', () => {
        const choose = vi.fn(), onClose = vi.fn();
        const t = target('building', { source: 'mark', ref: 'node:api', name: 'api' });
        const { getByTestId } = render(<ActionBar bus={fakeBus()} copy={copy} ports={{ choose, enterMark: vi.fn() }} target={t} live={() => t} focusFirst onClose={onClose} />);
        const bar = getByTestId('aw-actbar');
        expect([bar.getAttribute('role'), bar.getAttribute('aria-label')]).toEqual(['group', 'api']);
        expect(bar.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe(copy.actionBar);
        expect([...bar.querySelectorAll('[data-act]')].map((b) => b.getAttribute('data-act'))).toEqual(['enter', 'code', 'who', 'review']);
        expect(document.activeElement?.getAttribute('data-act')).toBe('enter');
        fireEvent.click(bar.querySelector('[data-act="who"]')!);
        expect(choose).toHaveBeenCalledWith('changes');
        fireEvent.keyDown(bar, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    it('regression: the shell shows the bar for the picked object and the tooltip for the hovered one, and no bar while walking', () => {
        const kiosk = EVERY_KIND.find((t) => t.kind === 'kiosk')!, door = EVERY_KIND.find((t) => t.kind === 'door')!;
        const props: InteractionDomProps = {
            bus: fakeBus(), copy, ports: { openPlace: vi.fn() }, roster: EVERY_KIND, live: () => EVERY_KIND, picked: { key: kiosk.key, how: 'pointer' },
            hover: door, over: door.key, focus: null, mode: 'look', pointer: () => ({ x: 10, y: 10 }), groundAt: () => null,
            onPick: vi.fn(), onOver: vi.fn(), onFocusKey: vi.fn(), onClear: vi.fn(),
        };
        const { queryByTestId, rerender } = render(<InteractionDom {...props} />);
        expect(queryByTestId('aw-actbar')?.dataset.key).toBe(kiosk.key);
        expect(queryByTestId('aw-tip')?.dataset.key).toBe(door.key);
        rerender(<InteractionDom {...props} mode="walk" />);
        expect(queryByTestId('aw-actbar')).toBeNull();
        expect(queryByTestId('aw-tip')).toBeNull();
    });

    it('regression: only the badge of the object that is pointed at or focused is asked for', () => {
        const [a, b] = EVERY_KIND as [Target, Target];
        const props: InteractionDomProps = {
            bus: fakeBus(), copy, ports: {}, roster: EVERY_KIND, live: () => EVERY_KIND, picked: null, hover: null, over: null, focus: null, mode: 'look',
            pointer: () => null, groundAt: () => null, onPick: vi.fn(), onOver: vi.fn(), onFocusKey: vi.fn(), onClear: vi.fn(),
        };
        const { container, rerender } = render(<InteractionDom {...props} />);
        const asked = () => [...container.querySelectorAll('[data-asked]')].map((el) => el.getAttribute('data-handle'));
        expect(asked()).toEqual([]);
        rerender(<InteractionDom {...props} hover={a} />);
        expect(asked()).toEqual([a.key]);
        rerender(<InteractionDom {...props} focus={b.key} />);
        expect(asked()).toEqual([b.key]);
    });
});

describe('Design grips', () => {
    it('regression: grips show only in Design, on the pieces their layer moves; dragging moves through the layer', () => {
        const move = vi.fn(), onPick = vi.fn();
        // A tag's target is named by its tag (targets.ts), so the fixture carries the same name.
        const piece = target('furniture', { key: 'desk', name: 'Desk', tag: { key: 'desk', kind: 'furniture', name: 'Desk', move } });
        const base = { bus: fakeBus(), copy, ports: {}, targets: [piece, target('kiosk')], live: () => [piece], picked: null, groundAt: () => [3, 4] as [number, number], onPick };
        const { container, rerender } = render(<DesignGrips {...base} designing={false} />);
        expect(container.querySelectorAll('[data-grip]')).toHaveLength(0);
        rerender(<DesignGrips {...base} designing />);
        const grip = container.querySelector<HTMLButtonElement>('[data-grip="desk"]')!;
        expect(grip.getAttribute('aria-label')).toBe('Drag to move: Desk');
        expect(grip.hidden).toBe(false);
        fireEvent.pointerDown(grip, { pointerId: 1 });
        expect(onPick).toHaveBeenCalledWith(piece, 'pointer');
        grip.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
        expect(move).toHaveBeenCalledWith(3, 4);
    });

    it('regression: R turns and Delete removes the picked piece, only in Design', () => {
        const turnRight = vi.fn(), remove = vi.fn();
        const piece = target('furniture', { key: 'desk', tag: { key: 'desk', kind: 'furniture', name: 'Desk', move: vi.fn(), actions: { turnRight, remove } } });
        const base = { bus: fakeBus(), copy, ports: {}, targets: [piece], live: () => [piece], picked: piece, groundAt: () => null, onPick: vi.fn() };
        const { rerender } = render(<DesignGrips {...base} designing={false} />);
        fireEvent.keyDown(window, { key: 'r' });
        expect(turnRight).not.toHaveBeenCalled();
        rerender(<DesignGrips {...base} designing />);
        fireEvent.keyDown(window, { key: 'r' });
        fireEvent.keyDown(window, { key: 'Delete' });
        expect(turnRight).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('regression: Delete and Backspace outside Design never remove the picked piece', () => {
        const remove = vi.fn();
        const piece = target('furniture', { key: 'desk', tag: { key: 'desk', kind: 'furniture', name: 'Desk', move: vi.fn(), actions: { remove } } });
        render(<DesignGrips bus={fakeBus()} copy={copy} ports={{}} targets={[piece]} live={() => [piece]} picked={piece} groundAt={() => null} onPick={vi.fn()} designing={false} />);
        fireEvent.keyDown(window, { key: 'Delete' });
        fireEvent.keyDown(window, { key: 'Backspace' });
        expect(remove).not.toHaveBeenCalled();
    });
});

describe('the stage\'s own selection', () => {
    it('regression: a mark is selected and entered through its proxy, and the proxy\'s pressed state is the selection', () => {
        const root = document.createElement('div');
        const proxy = document.createElement('button');
        proxy.dataset.id = 'node:api';
        const clicked = vi.fn(), keyed = vi.fn();
        proxy.addEventListener('click', () => { clicked(); proxy.setAttribute('aria-pressed', 'true'); });
        proxy.addEventListener('keydown', (e) => keyed(e.key));
        root.appendChild(proxy);
        const bus = fakeBus(root);
        expect(selectedMark(bus)).toBeNull();
        expect(selectMark(bus, 'node:api')).toBe(true);
        expect(clicked).toHaveBeenCalled();
        expect(selectedMark(bus)).toBe('node:api');
        expect(enterMark(bus, 'node:api')).toBe(true);
        expect(keyed).toHaveBeenCalledWith('Enter');
        expect(selectMark(bus, 'node:none')).toBe(false);
    });

    it('shares the picked key with the other world layers', () => {
        const bus = fakeBus();
        const { result } = renderHook(() => useWorldSelected(bus));
        expect(result.current).toBeNull();
        act(() => setWorldSelected(bus, 'agent:a1'));
        expect(result.current).toBe('agent:a1');
        expect(renderHook(() => useWorldSelected(null)).result.current).toBeNull();
    });
});
