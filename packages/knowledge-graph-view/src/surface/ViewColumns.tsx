import { useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { WorldGraphContext, type WorldGraph } from '../viewSpec/worldGraph';
/**
 * The columns of the view (design prototype `#main`): the stage (the picture, with the Code pane docked in it) and the Answer column beside it. Which of them
 * are in the layout, and where the Answer sits, is `usePane`'s call; this lays them out. The stage stays MOUNTED while a single-pane layout shows the
 * Answer (hidden, not unmounted), so the picture keeps its camera and selection.
 */

import type { AnswerColumn } from './Drawer';
import { SinglePaneContext } from './singlePane';
import type { PaneModel } from './usePane';

export interface ViewColumnsProps {
    pane: PaneModel;
    world?: WorldGraph | null;
    showAnswer?: boolean;
    /** The stage column: the Lines dock, the scene and the journey. */
    stage: ReactNode;
    /** The Answer column, built for the place it sits. */
    answer(column: AnswerColumn): ReactNode;
    /** Drawn over both columns (the first-run welcome card); absent or null ⇒ nothing. */
    overlay?: ReactNode;
}

/**
 * The Answer in the World's panel. The open place tab has a slot of its own, which it keeps while a tab of this view is in front of it
 * (`WorldGraph.covered`): it is then one and the same panel, hidden, with what was typed in it. What is in front is drawn in the other.
 */
function WorldAnswers({ world, showAnswer, answer }: { world: WorldGraph; showAnswer: boolean | undefined; answer: ViewColumnsProps['answer'] }) {
    const tab = world.placeTab ?? world.covered?.tab ?? null;
    const panel = world.placeTab ? world.panel : world.covered?.panel ?? null;
    const shown = world.placeTab ? world.open : false;
    const place = useMemo<WorldGraph>(() => ({ ...world, tab: 'object', placeTab: tab, covered: null, panel, open: shown }), [world, tab, panel, shown]);
    return (
        <>
            {tab && panel && (shown || world.covered) && createPortal(<WorldGraphContext.Provider value={place}>{answer('pane')}</WorldGraphContext.Provider>, panel, 'place')}
            {!world.placeTab && world.open && world.panel && showAnswer && createPortal(answer('pane'), world.panel, 'front')}
        </>
    );
}

export function ViewColumns({ pane, stage, answer, overlay, world, showAnswer }: ViewColumnsProps) {
    return (
        <SinglePaneContext.Provider value={!world && pane.columns === 'single'}>
            <div data-testid="kg-columns" data-columns={pane.columns} data-pane={pane.pane} style={{ position: 'relative', flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>
                <div style={{ display: world || pane.stage ? 'flex' : 'none', minWidth: 0, flex: 1, minHeight: 0 }}>{stage}</div>
                {world ? <WorldAnswers world={world} showAnswer={showAnswer} answer={answer} /> : pane.answer && answer(pane.answer)}
                {overlay}
            </div>
        </SinglePaneContext.Provider>
    );
}
