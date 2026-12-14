/**
 * The drill state of the map: a stack of frames (package, then class, then function) over the
 * world map, the level's view, and the station picked inside it. "Go inside" pushes, "↑ Out to"
 * pops. The view is derived (`buildDrillView`), so the hook only holds the stack and memoizes it.
 *
 * The stored graph holds files only. When a host can read definitions (`KnowledgeGraphSource.symbolsOf`),
 * going inside a package asks for those of its top files (at most `SYMBOL_FILES`) and the class and
 * function levels are built from the answer; the symbols live in this hook, never in the graph.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { SymbolRecord } from '../../types';
import { fileRefOf, stationOfRef, type StationModel } from '../stations';
import { tailOf } from '../outlineGraph';
import { buildDrillView, hasSymbols, type DrillFrame, type DrillLevel, type DrillView } from './drillView';
import { folderFrameOf, folderOfKey, isStructuralLevel, LEVEL_RANK, parentFramesOf } from './levelFrames';
import { groupWorldStations } from './worldBuilding';
import { worldFloorFiles, worldLayerRef } from './worldFloor';
import { anchorFilesOf, reanchorDrill } from './reanchorDrill';
import { SYMBOL_FILES, isClassLike, membersOfClass, symbolSort, symbolsOf, symbolsOfFile, withSymbolRecords } from './symbols';

/** The package moves of one re-anchor; `seq` changes with every one. */
export interface Reanchored { seq: number; moves: ReadonlyMap<string, string> }

/** `ref` is the frame's own ref: a station id, a folder path (system, app) or a node ref. A folder mark is asked about by its slot key (`dir:<path>`). */
export type EnterCheck = { can: true; level: DrillLevel; ref?: string } | { can: false; reason: 'noSymbols' | 'leaf' | 'deepest' | 'unknown' };

/** The drill key (`level:ref`) of the frame an allowed enter of `id` lands on: `ref` only differs from `id` for a folder. */
export const enterKeyOf = (check: Extract<EnterCheck, { can: true }>, id: string): string => `${check.level}:${check.ref ?? id}`;

/** Reads the definitions of some files (the source's `symbolsOf` bound to its root); undefined on a host that cannot. */
export type SymbolLoader = (fileRefs: string[]) => Promise<SymbolRecord[]>;

export interface DrillModel {
    stack: readonly DrillFrame[];
    /** The view of the innermost level; null on the world map. */
    view: DrillView | null;
    /** Inside a level: "↑ Out to" goes up. */
    canOut: boolean;
    /** The level above (named in "↑ Out to {name}"); null above the first level, where the world map is the parent. */
    parent: DrillFrame | null;
    /** The station picked inside the drilled level. */
    selected: string | null;
    select(id: string | null): void;
    canEnter(id: string): EnterCheck;
    /** The frame `enter(id)` lands on (a level holding one child is skipped through), or null when it cannot be entered. */
    frameOf(id: string): DrillFrame | null;
    /** `replace`: the frame takes the place of the innermost one (the skip rule: a level of exactly one child is never stood on). */
    enter(id: string, replace?: boolean): void;
    /** Jump to a station from anywhere: its parent levels are stood on too, so "out" climbs through them. Anything else is `enter`ed. */
    enterPath(id: string): void;
    openFile?(ref: string): void;
    selectFloor?(buildingId: string, layerId: string, name: string): void;
    hasMembers?(ref: string): boolean;
    /** Climb back to a depth. 0 is the system (the world map). A depth at or past the current one stays. */
    climb(depth: number): void;
    out(): void;
    /** Definitions are being read: a file without symbols may only be one that has not arrived yet. */
    loading: boolean;
    /** The name of a level the map no longer has (the view went back out of it); null once the person moves on. */
    notice: string | null;
    /** The definitions read so far, append-only (the stage places a drilled level's symbols from them, PRD 43 B7). */
    symbols: readonly SymbolRecord[];
    /** Load definitions for a file opened directly from a hierarchy. */
    loadFileSymbols?(ref: string): void;
    /** The package frames the last rebuilt map moved (old id → new id), numbered so each is seen once: what is keyed by a package id follows it. */
    reanchored: Reanchored;
}

/** The level a station (or a file, or a symbol) opens from `level`: world → system → app → package → class → function (system and app are entered through their folder marks). */
const NEXT: Record<string, DrillLevel | undefined> = { world: 'package', system: 'package', app: 'package', package: 'class', layer: 'class', class: 'function' };

export function useDrill(graph: KnowledgeGraph | null, world: StationModel, load?: SymbolLoader, grouped = false): DrillModel {
    const [stack, setStack] = useState<readonly DrillFrame[]>([]);
    const [selected, setSelected] = useState<string | null>(null);
    const [records, setRecords] = useState<readonly SymbolRecord[]>([]);
    const [pending, setPending] = useState(0);
    const [notice, setNotice] = useState<string | null>(null);
    const [reanchored, setReanchored] = useState<Reanchored>({ seq: 0, moves: new Map() });
    const rootId = graph?.scope.rootId;
    // Which FILES were asked about (a re-enter, or a package re-anchored onto a renumbered station, does not ask again: station ids
    // change between builds, files do not), and which root's answers still count.
    const asked = useRef(new Set<string>());
    const generation = useRef(0);
    useEffect(() => {
        generation.current += 1;
        asked.current = new Set();
        setStack([]); setSelected(null); setRecords([]); setPending(0); setNotice(null);
    }, [rootId]);

    // The graph as the drill reads it: the stored files plus the definitions loaded so far.
    const full = useMemo(() => (graph ? withSymbolRecords(graph, records) : null), [graph, records]);

    // Asks the host for the definitions of those of `files` not asked about yet; never asks for nothing.
    const requestSymbols = useCallback((files: readonly string[]) => {
        const refs = files.filter((f) => !asked.current.has(f));
        if (!load || refs.length === 0) return;
        for (const f of refs) asked.current.add(f);
        const mine = generation.current;
        setPending((n) => n + 1);
        const settle = (): void => { if (mine === generation.current) setPending((n) => Math.max(0, n - 1)); };
        load(refs).then((got) => {
            // An answer for a root the person has left is not for this graph.
            if (mine !== generation.current) return;
            setRecords((have) => {
                const seen = new Set(have.map((r) => r.ref));
                return [...have, ...got.filter((r) => !seen.has(r.ref))];
            });
            settle();
        }, () => {
            // A host that fails to read leaves the levels below the package showing files, as a host without the port does; entering again retries.
            if (mine === generation.current) for (const f of refs) asked.current.delete(f);
            settle();
        });
    }, [load]);

    // The map can change under the person (a re-review, Live): a package that moved follows its files to the station that
    // holds them now (and reads the definitions of the files of it that have none yet); a level whose files are gone is
    // left, and said so.
    useEffect(() => {
        if (!full) return;
        const fresh = reanchorDrill(stack, world, (ref) => full.nodes.some((n) => n.ref === ref), full);
        if (fresh.stack === stack) return;
        if (fresh.moved.size > 0) {
            setReanchored((r) => ({ seq: r.seq + 1, moves: fresh.moved }));
            for (const to of fresh.moved.values()) requestSymbols((world.byId.get(to)?.refs ?? []).slice(0, SYMBOL_FILES));
        }
        if (fresh.notice !== null) { setNotice(fresh.notice); setSelected(null); }
        setStack(fresh.stack);
    }, [world, full, stack, requestSymbols]);
    const view = useMemo(() => {
        const top = stack[stack.length - 1];
        // A system or an app is drawn by the level scene over the world's stations: it has no view of its own.
        return full && top && !isStructuralLevel(top.level) ? buildDrillView(full, world, top, records, grouped) : null;
    }, [full, world, stack, records, grouped]);

    const hasMembers = useCallback((ref: string) => {
        if (!full) return false;
        const symbols = symbolsOfFile(symbolsOf(full), fileRefOf(ref));
        const parent = symbols.find((node) => node.ref === ref);
        return !!parent && isClassLike(symbolSort(parent)) && membersOfClass(symbols, parent).length > 0;
    }, [full]);

    const canEnter = useCallback((id: string): EnterCheck => {
        // An empty stack IS the world level. Branch on length, not `top?.level ?? 'world'`: without
        // `noUncheckedIndexedAccess` (the frontend's config) the index narrows to `DrillFrame` and 'world' drops out.
        const level: DrillLevel | 'world' = stack.length === 0 ? 'world' : stack[stack.length - 1]!.level;
        const next = NEXT[level];
        if (!next) return { can: false, reason: 'deepest' };
        if (view?.leaves.has(id)) return { can: false, reason: 'leaf' };
        if (isStructuralLevel(level)) {
            // A folder mark is a system or an app; a station is a package. Only a deeper level than the one on show is entered.
            const folder = folderOfKey(id);
            if (folder !== null) {
                const frame = graph ? folderFrameOf(graph, folder, world) : null;
                if (!frame) return { can: false, reason: 'unknown' };
                return LEVEL_RANK[frame.level] > LEVEL_RANK[level] ? { can: true, level: frame.level, ref: frame.ref } : { can: false, reason: 'deepest' };
            }
            return world.byId.has(id) ? { can: true, level: 'package' } : { can: false, reason: 'unknown' };
        }
        if (level === 'layer') {
            return view?.stations.byId.has(id) ? { can: true, level: 'class' } : { can: false, reason: 'unknown' };
        }
        if (!full || !hasSymbols(full)) return { can: false, reason: 'noSymbols' };
        if (level === 'package' && symbolsOfFile(symbolsOf(full), id).length === 0) return { can: false, reason: 'noSymbols' };
        if (level === 'class' && full.nodes.find((n) => n.ref === id)?.kind !== 'symbol') return { can: false, reason: 'noSymbols' };
        return { can: true, level: next };
    }, [stack, view, world, full, graph]);

    // The frame an enter lands on: a system or an app is named as the outline names it; a package or deeper keeps its own name.
    const frameOf = useCallback((id: string): DrillFrame | null => {
        const check = canEnter(id);
        if (!check.can) return null;
        if (check.level === 'system' || check.level === 'app') return graph ? folderFrameOf(graph, check.ref ?? id, world) : null;
        const name = view?.stations.byId.get(id)?.name ?? world.byId.get(id)?.name ?? id;
        return check.level === 'package' ? { level: check.level, ref: id, name, files: anchorFilesOf(world, id) } : { level: check.level, ref: id, name };
    }, [canEnter, graph, view, world]);

    const enter = useCallback((id: string, replace = false) => {
        const frame = frameOf(id);
        if (!frame) return;
        // `replace`: the skip rule (a level with exactly one child is not shown) puts the child where that level stood.
        setStack((s) => [...(replace ? s.slice(0, -1) : s), frame]);
        setSelected(null);
        setNotice(null);
        // The most important files first; the HOST applies the one real cap, this only keeps the request small.
        if (frame.level === 'package') requestSymbols((world.byId.get(frame.ref)?.refs ?? []).slice(0, SYMBOL_FILES));
    }, [frameOf, world, requestSymbols]);

    // A package with the system and app frames above it: the whole stack a jump to it stands on.
    const pathTo = useCallback((stationId: string, name: string, files: string[]): DrillFrame[] => [
        ...(graph ? parentFramesOf(graph, world, stationId) : []),
        { level: 'package', ref: stationId, name, files },
    ], [graph, world]);

    const enterPath = useCallback((id: string) => {
        const station = world.byId.get(id);
        if (!station) { enter(id); return; }
        setStack(pathTo(id, station.name, anchorFilesOf(world, id)));
        setSelected(null);
        setNotice(null);
        requestSymbols(station.refs.slice(0, SYMBOL_FILES));
    }, [world, enter, pathTo, requestSymbols]);

    const openFile = useCallback((ref: string) => {
        const id = stationOfRef(world, ref);
        const station = id ? world.byId.get(id) : undefined;
        if (!station || !station.refs.includes(ref)) return;
        setStack((current) => {
            const floor = current.findIndex((frame) => frame.level === 'layer' && frame.files?.includes(ref));
            const path = floor < 0 ? pathTo(station.id, station.name, [ref]) : current.slice(0, floor + 1);
            return [...path, { level: 'class', ref, name: tailOf(ref) }];
        });
        setSelected(null);
        setNotice(null);
        requestSymbols([ref]);
    }, [world, pathTo, requestSymbols]);

    const selectFloor = useCallback((buildingId: string, layerId: string, name: string) => {
        if (!graph) return;
        const buildings = groupWorldStations(world).byStation;
        const building = buildings.get(buildingId);
        if (!building) return;
        const files = worldFloorFiles(graph, world, building.id, layerId);
        if (!files.length) return;
        const floor: DrillFrame = { level: 'layer', ref: worldLayerRef(building.id, layerId), name, files };
        setStack((current) => {
            const index = current.findIndex((f) => f.level === 'package' && buildings.get(f.ref) === building);
            if (index < 0 || current.at(-1)?.ref === floor.ref) return current;
            return [...current.slice(0, index + 1), floor];
        });
        setSelected(null);
        setNotice(null);
        requestSymbols(files.slice(0, SYMBOL_FILES));
    }, [graph, world, requestSymbols]);

    const climb = useCallback((depth: number) => {
        const n = Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 0;
        if (n >= stack.length) return;
        setStack((s) => s.slice(0, n));
        setSelected(null);
        setNotice(null);
    }, [stack.length]);
    const out = useCallback(() => { setStack((s) => s.slice(0, -1)); setSelected(null); setNotice(null); }, []);
    return {
        stack, view, canOut: stack.length > 0, parent: stack[stack.length - 2] ?? null, selected, select: setSelected, canEnter, frameOf, enter, enterPath, openFile, selectFloor, hasMembers, climb, out,
        loading: pending > 0, notice, symbols: records, loadFileSymbols: (ref) => requestSymbols([ref]), reanchored,
    };
}
