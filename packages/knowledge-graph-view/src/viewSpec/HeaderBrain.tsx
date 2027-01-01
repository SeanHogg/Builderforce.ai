/** The header's Brain button, the one way to the chat: it opens and closes it, and says what happened in it while it was shut. */
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import './worldHeader.css';

/** What waits in a chat that is shut. `needs`: a person has to decide something; `unread`: replies nobody has read. */
export interface WorldBrainNews { tone: 'needs' | 'unread'; count: number; label: string }

/** What the button toggles, and whether the chat is on show. A host whose chat is not in this page leaves `shown` out. */
export interface WorldBrain {
    shown?: boolean;
    toggle(): void;
    news?: WorldBrainNews | undefined;
    /** Brain is at work, in the host's words. */
    working?: string | undefined;
}

export function HeaderBrain({ copy, brain: { shown, toggle, news, working } }: { copy: Pick<AgentWorldCopy, 'brain' | 'brainTitle'>; brain: WorldBrain }) {
    const says = news?.label ?? working;
    return <button type="button" className="aw-header__btn aw-header__framed aw-header__brain" data-header-part="brain" data-testid="agent-world-brain" data-working={working ? '' : undefined}
        aria-label={says ? `${copy.brain}: ${says}` : copy.brain} title={says ?? copy.brainTitle} aria-pressed={shown} onClick={toggle}>
        <Icon name="sparkles" size={16} /><span className="aw-header__label">{copy.brain}</span>
        {news && <b className="aw-needs__count" data-tone={news.tone}>{news.count}</b>}
    </button>;
}
