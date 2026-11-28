/**
 * Which of Code | Picture | Answer is on show, and where each one sits (design prototype `#main`, `body[data-pane]`). ONE state for every width:
 *
 *  - `wide` (above 1200px)  three columns: Code (the stage's docked pane, shown or hidden by its own chevron), the picture, the Answer as a fixed column.
 *    There is no switch.
 *  - `side` (901..1200px)   the picture plus ONE side column showing the Code or the Answer (the switch has those two; the default is the Answer).
 *  - `single` (≤900px)      one pane at a time, the switch has all three; the default is the Picture.
 *
 * A pane the view cannot show (no Code pane on a camera without one, no Answer before a graph exists) is not in the switch and never picked. A drawer panel
 * opened from anywhere (a card's action, the Reviews chip) brings the Answer forward where it is not on show.
 */

import { useEffect, useState } from 'react';
import type { Columns } from '../layout';
import type { AnswerColumn } from './Drawer';

export type Pane = 'code' | 'picture' | 'answer';

export interface PaneInput {
    columns: Columns;
    /** A camera with a code pane is on. */
    hasCode: boolean;
    /** The Answer exists (a graph is drawn, or the Reviews panel is open without one). */
    hasAnswer: boolean;
    /** The surface's open drawer panel (null = the Act tab). */
    panel: string | null;
    /** The wide layout's own code-pane toggle (`usePanelVisibility`). */
    wideCode: boolean;
    onWideCode(): void;
}

export interface PaneModel {
    columns: Columns;
    /** The pane on show (`wide` shows all of them: `picture`). */
    pane: Pane;
    /** The switch's panes, in order; fewer than two ⇒ no switch. */
    items: readonly Pane[];
    setPane(pane: Pane): void;
    /** The stage (the picture, with the Code pane docked in it) is in the layout. */
    stage: boolean;
    /** The Answer column, and where it sits; false = not in the layout. */
    answer: AnswerColumn | false;
    /** The stage shows its code pane. */
    codeShown: boolean;
    toggleCode(): void;
    /** A pick that leaves the Code (a station chosen in the Lines list) brings the picture forward where it is a pane of its own. */
    showPicture(): void;
}

const SWITCH: Record<Columns, (i: Pick<PaneInput, 'hasCode' | 'hasAnswer'>) => Pane[]> = {
    wide: () => [],
    side: (i) => [...(i.hasCode ? ['code' as const] : []), ...(i.hasAnswer ? ['answer' as const] : [])],
    single: (i) => [...(i.hasCode ? ['code' as const] : []), 'picture', ...(i.hasAnswer ? ['answer' as const] : [])],
};

export function usePane(input: PaneInput): PaneModel {
    const { columns, hasCode, hasAnswer, panel, wideCode, onWideCode } = input;
    const [choice, setChoice] = useState<Pane | null>(null);
    useEffect(() => { if (panel) setChoice('answer'); }, [panel]);
    const items = SWITCH[columns]({ hasCode, hasAnswer });
    const fallback: Pane = columns === 'single' ? 'picture' : hasAnswer ? 'answer' : hasCode ? 'code' : 'picture';
    const pane: Pane = columns === 'wide' ? 'picture' : choice && items.includes(choice) ? choice : fallback;
    const away: Pane = columns === 'single' ? 'picture' : 'answer';
    const codeShown = columns === 'wide' ? wideCode : pane === 'code';
    return {
        columns, pane, items, setPane: setChoice,
        stage: !(columns === 'single' && pane === 'answer'),
        answer: !hasAnswer ? false : columns === 'wide' ? 'answer' : columns === 'side' ? (pane === 'answer' ? 'side' : false) : pane === 'answer' ? 'pane' : false,
        codeShown,
        toggleCode: () => { if (columns === 'wide') onWideCode(); else setChoice(codeShown ? away : 'code'); },
        showPicture: () => { if (columns === 'single') setChoice('picture'); },
    };
}
