/** The veils over the hidden objects that other layers draw (`faint.ts`): each fades what is under it into the ground. */

import { useMemo } from 'react';
import { Part } from '../landmarks/parts';
import { boxShape } from '../worldShapes';
import { FAINT, veilsOf } from './faint';
import type { FieldObjects } from './fieldObjects';

const VEIL_SURFACE = { transparent: true, opacity: 1 - FAINT, depthWrite: false } as const;

export function FieldVeils({ objects, colour }: { objects: FieldObjects; colour: string }) {
    const veils = useMemo(() => veilsOf(objects), [objects]);
    return <>{veils.map(({ id, at, size }) => <Part key={id} shape={boxShape(size)} color={colour} at={at} surface={VEIL_SURFACE} shadow="none" />)}</>;
}
