/**
 * The stage host's diagram state: which notation diagram is picked for this root and camera (the Sequence camera shows its
 * sequence diagram by default), the scene the picker built for it, and the node picked on it. Picking a node opens the
 * Selected tab; a C4 node (or a drill) activates the ref it stands for.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiagramId } from '../../surface/diagrams/catalog';
import type { PlacementCamera } from '../types';
import { C4_NEXT } from './DiagramPicker';
import { diagramKey, type DiagramScene } from './diagramPlacement';

export function useStageDiagram(rootId: string, camera: PlacementCamera, choose: ((tab: 'selected') => void) | undefined) {
    const [pick, setPick] = useState<{ root: string; camera: PlacementCamera; id: DiagramId } | null>(null);
    const [scene, setScene] = useState<DiagramScene | null>(null);
    const [selection, setSelection] = useState<string | null>(null);
    /** The picker's way to open a ref (`DiagramPicker.activationRef`). */
    const activate = useRef<((ref: string) => void) | null>(null);
    const active = pick?.root === rootId && pick.camera === camera ? pick.id : camera === 'sequence' ? 'sequenceDiagram' : null;
    const notation = active && scene?.id === active ? scene : null;
    const visible = active && (active !== 'sequenceDiagram' && active !== 'msc' || notation) ? active : null;
    const node = notation?.model.nodes.find((candidate) => diagramKey(candidate.id) === selection);
    useEffect(() => { if (selection) choose?.('selected'); }, [selection, choose]);
    const show = useCallback((id: DiagramId | null) => {
        setSelection(null);
        setPick(id ? { root: rootId, camera, id } : null);
    }, [rootId, camera]);
    const pickNotation = (key: string, open = false) => {
        setSelection(key);
        const picked = notation?.model.nodes.find((candidate) => diagramKey(candidate.id) === key);
        if (notation && picked?.ref && (open || C4_NEXT[notation.id])) activate.current?.(picked.ref);
    };
    /** Esc over a diagram: drop the picked node, else close the diagram. */
    const escape = () => {
        if (selection) setSelection(null);
        else setPick(null);
    };
    return { active, notation, visible, node, selection, setSelection, setScene, activate, show, pickNotation, escape, close: () => setPick(null) };
}
