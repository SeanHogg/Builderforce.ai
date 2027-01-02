import { useEffect, useRef, useState } from 'react';
import type { TwinWorld } from '@builderforce/stage3d/models';
import { ARRANGE_PARTS, isEmptyPlan, type ArrangeAnswer, type ArrangePart, type ArrangePlan, type LeftOut } from '../stage/world/worldFile/arrangement';
import { fillTemplate } from '../template';
import { RailActions, RailAnswer } from './railParts';
import { roomTitleOf } from './roomWords';
import type { RoomDesignerLabels, RoomSurroundings } from './roomDesignerTypes';

const countOf = (record: object): number => Object.keys(record).length;

/** What the file would change here, as the World is now. Loaded with the ground's rules, when a World file is open. */
async function planNow(surroundings: RoomSurroundings, world: TwinWorld): Promise<ArrangePlan> {
    const [{ arrangePlan }, { cityOnShow }] = await Promise.all([import('../stage/world/worldFile/arrangePlan'), import('../stage/world/worldFile/cityOnShow')]);
    return arrangePlan(surroundings, world, cityOnShow());
}

/** The World has not changed for this long: then the plan is made again. */
const SETTLED_MS = 300;

/** Keeps the plan as the World changes; null while the first one is made. */
function usePlan(surroundings: RoomSurroundings | undefined, world: TwinWorld): { plan: ArrangePlan | null; failed: boolean } {
    const [state, setState] = useState<{ plan: ArrangePlan | null; failed: boolean }>({ plan: null, failed: false });
    const first = useRef(true);
    useEffect(() => {
        if (!surroundings) return undefined;
        let current = true;
        const make = () => {
            planNow(surroundings, world).then((plan) => { if (current) setState({ plan, failed: false }); }, (error: unknown) => {
                console.error('[room] what the World file changes could not be worked out', error);
                if (current) setState({ plan: null, failed: true });
            });
        };
        const waiting = setTimeout(make, first.current ? 0 : SETTLED_MS);
        first.current = false;
        return () => { current = false; clearTimeout(waiting); };
    }, [surroundings, world]);
    return state;
}

/** So many names are told for one reason; the others are counted. */
const MOST_NAMES = 12;

/** One line for each reason: whom it holds back, and the reason. */
function leftLines(left: readonly LeftOut[], labels: RoomDesignerLabels): string[] {
    const reasons = new Map<string, { names: string[]; nameless: Map<ArrangePart, number> }>();
    for (const { part, name, why } of left) {
        const reason = typeof why === 'string' ? labels.arrangeWhy[why] : why.said;
        const held = reasons.get(reason) ?? { names: [], nameless: new Map<ArrangePart, number>() };
        reasons.set(reason, held);
        if (name) held.names.push(name); else held.nameless.set(part, (held.nameless.get(part) ?? 0) + 1);
    }
    return [...reasons].map(([why, { names, nameless }]) => {
        const all = [...names, ...[...nameless].map(([part, n]) => fillTemplate(labels.arrangeNameless[part], { n }))], told = all.slice(0, MOST_NAMES).join(', ');
        return fillTemplate(labels.arrangeLeftLine, { why, names: all.length > MOST_NAMES ? fillTemplate(labels.arrangeMore, { names: told, n: all.length - MOST_NAMES }) : told });
    });
}

function LeftList({ left, labels }: { left: readonly LeftOut[]; labels: RoomDesignerLabels }) {
    if (!left.length) return null;
    return <>
        <h4>{labels.arrangeLeft}</h4>
        <ul className="aw-rd-list">{leftLines(left, labels).map((line) => <li key={line}>{line}</li>)}</ul>
    </>;
}

function Changes({ plan, labels }: { plan: ArrangePlan; labels: RoomDesignerLabels }) {
    if (isEmptyPlan(plan)) return <p className="aw-rd-hint">{labels.arrangeSame}</p>;
    return <>
        <h4>{labels.arrangeChanges}</h4>
        <ul className="aw-rd-list">
            {ARRANGE_PARTS.filter((part) => plan.changes[part] > 0).map((part) => <li key={part}>{fillTemplate(labels.arrangeChange[part], { n: plan.changes[part] })}</li>)}
            {plan.takenAway > 0 && <li>{fillTemplate(labels.arrangeTakesAway, { n: plan.takenAway })}</li>}
        </ul>
    </>;
}

type Done = { step: 'ready' } | { step: 'busy' } | ({ step: 'failed' } & Pick<ArrangeAnswer, 'left'>) | ({ step: 'done' } & Pick<ArrangeAnswer, 'left' | 'undone'>);

export interface WorldArrangementSectionProps {
    world: TwinWorld;
    fileName: string;
    surroundings: RoomSurroundings | undefined;
    labels: RoomDesignerLabels;
}

/** The arrangement a World file holds: how much it is, what it would change here and what it cannot, and the one button that does it. */
export function WorldArrangementSection({ world, fileName, surroundings, labels }: WorldArrangementSectionProps) {
    const { plan, failed } = usePlan(surroundings, world), arrange = surroundings?.arrange;
    const [state, setState] = useState<Done>({ step: 'ready' });
    const now = useRef(surroundings);
    now.current = surroundings;
    const undone = state.step === 'done' ? state.undone : undefined;
    // Taken back: the plan is shown again, ready to be applied.
    useEffect(() => undone?.(() => setState({ step: 'ready' })), [undone]);
    const { layout, stands, sessions, objects } = world;
    const apply = async () => {
        const from = now.current;
        if (!from?.arrange?.allowed) return;
        setState({ step: 'busy' });
        try {
            // The World may have changed since the page told of it.
            const fresh = await planNow(from, world), answer = await from.arrange.apply(fresh, roomTitleOf(fileName));
            setState(answer.done ? { step: 'done', left: [...fresh.left, ...answer.left], undone: answer.undone } : { step: 'failed', left: answer.left });
        } catch (error) {
            console.error('[room] the World could not be arranged like the file', error);
            setState({ step: 'failed', left: [] });
        }
    };
    const busy = state.step === 'busy', isDone = state.step === 'done';
    return <section className="aw-rd-sect" data-testid="world-arrangement">
        <h4>{labels.arrangeTitle}</h4>
        <p className="aw-rd-hint">{fillTemplate(labels.arrangeHolds, {
            things: countOf(stands), sessions: sessions.length, objects: countOf(objects), landscape: countOf(layout.scenery) + countOf(layout.decor),
        })}</p>
        {arrange && !arrange.allowed && <p className="aw-rd-warn" role="status">{labels.arrangeRefused}</p>}
        {arrange?.allowed && plan && !isDone && <>
            <Changes plan={plan} labels={labels} />
            <LeftList left={plan.left} labels={labels} />
            {!isEmptyPlan(plan) && <RailActions label={labels.arrangeTitle} actions={[
                { id: 'arrange', label: busy ? labels.arranging : labels.arrangeApply, icon: 'check', shown: true, disabled: busy, run: () => void apply() },
            ]} />}
        </>}
        {state.step === 'done' && <>
            <RailAnswer>{labels.arrangeDone}</RailAnswer>
            <LeftList left={state.left} labels={labels} />
        </>}
        {(failed || state.step === 'failed') && <RailAnswer failed>{labels.arrangeFailed}</RailAnswer>}
        {/* The plan above tells what it left out itself. */}
        {state.step === 'failed' && <LeftList left={state.left} labels={labels} />}
    </section>;
}
