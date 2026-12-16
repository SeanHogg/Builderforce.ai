/**
 * The stage marks' EXISTING select and drill paths, reached from the interaction layer: a mark's a11y proxy
 * (`StageProxies`) is the button that selects it (`onSelect`) and, pressed with Enter while selected, goes inside it
 * (`onDrill`). Its `aria-pressed` is the stage's selection. No second picker and no second selection state.
 */

import type { StageBus } from '../anchor/stageBus';
import { takeElevator } from '../drill/enterWorldFloor';

function proxyOf(bus: StageBus, key: string): HTMLElement | null {
    return [...(bus.proxyRoot?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find((el) => el.getAttribute('data-id') === key) ?? null;
}

/** Selects the mark through its proxy; false when it has none on show. */
export function selectMark(bus: StageBus, key: string): boolean {
    const el = proxyOf(bus, key);
    el?.click();
    return !!el;
}

/** Goes inside the selected mark (Enter on its proxy, the stage's own drill key). */
export function enterMark(bus: StageBus, key: string): boolean {
    const el = proxyOf(bus, key);
    if (!el) return false;
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return true;
}

/**
 * Takes the elevator to floor `layerId` of the building on show: the stage's drill (`bus.selectFloor`, the elevator panel's own
 * path). False when there is no such floor or no drill to take it.
 */
export function enterFloor(bus: StageBus, layerId: string): boolean {
    const elevator = bus.placement?.worldFloors;
    return !!elevator && !!bus.selectFloor && takeElevator(elevator, layerId, bus.selectFloor);
}

/** The stage's selected mark key, or null. */
export function selectedMark(bus: StageBus): string | null {
    return bus.proxyRoot?.querySelector('[data-id][aria-pressed="true"]')?.getAttribute('data-id') ?? null;
}

/**
 * Calls `fn` with the selected mark whenever the stage's selection changes (the proxies' `aria-pressed`). The proxies'
 * root can be replaced by a re-mount: each settle re-attaches to the current one.
 */
export function watchMarkSelection(bus: StageBus, fn: (key: string | null) => void): () => void {
    let root: HTMLElement | null = null;
    let last: string | null | undefined;
    const emit = () => { const key = selectedMark(bus); if (key !== last) { last = key; fn(key); } };
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(emit);
    const attach = () => {
        if (bus.proxyRoot === root) return emit();
        observer?.disconnect();
        root = bus.proxyRoot;
        if (root) observer?.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
        emit();
    };
    attach();
    const off = bus.onSettle(attach);
    return () => { off(); observer?.disconnect(); };
}
