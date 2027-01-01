/**
 * WHAT THE WORLD HAS TO TELL: that an edit was not saved, that two people changed the same thing, that the folder has an old office. A
 * host gives them through its contract (`worldHostContract.tsx`) and the World draws them over its stage, each with what the person can
 * do about it. None is a sentence without a way on.
 */

import { useState, type ReactElement } from 'react';
import './worldNotices.css';

export interface WorldNoticeAction {
    id: string;
    label: string;
    run: () => void;
}

export interface WorldNotice {
    id: string;
    /** `problem` is read out at once; `info` waits its turn. */
    tone: 'info' | 'problem';
    text: string;
    /** More about it, each on its own line. */
    lines?: readonly string[];
    /** What the person can do. The first one leads. */
    actions: readonly WorldNoticeAction[];
    /** What there is to look through before deciding: opened under the sentence by its own button. */
    review?: { label: string; body: ReactElement };
}

export function WorldNoticeRow({ notice: { id, tone, text, lines, actions, review } }: { notice: WorldNotice }) {
    const [open, setOpen] = useState(false);
    return <section className="aw-notice" data-tone={tone} data-notice={id} role={tone === 'problem' ? 'alert' : 'status'}>
        <p>{text}</p>
        {lines?.map(line => <p key={line} className="aw-notice__line">{line}</p>)}
        {actions.length || review ? <div className="aw-notice__actions">
            {review ? <button type="button" className="aw-btn" aria-expanded={open} onClick={() => setOpen(was => !was)}>{review.label}</button> : null}
            {actions.map(action => <button key={action.id} type="button" className="aw-btn" data-action={action.id} onClick={action.run}>{action.label}</button>)}
        </div> : null}
        {open && review ? <div className="aw-notice__review">{review.body}</div> : null}
    </section>;
}

/** All of them, over the stage. Nothing at all when there is nothing to tell. */
export function WorldNotices({ notices }: { notices: readonly WorldNotice[] }) {
    return notices.length ? <div className="aw-notices" data-testid="agent-world-notices">{notices.map(notice => <WorldNoticeRow key={notice.id} notice={notice} />)}</div> : null;
}
