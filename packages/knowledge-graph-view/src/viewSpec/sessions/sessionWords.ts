/** What the World says about a session in hand: why ground is refused, what went wrong, and what was done. Words only, one place for each. */

import type { FixedSiteKind } from '@builderforce/creation-canvas-contract';
import type { GroundRefusal } from '../../stage/world/sessions/sessionGround';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { SessionAim, SessionProblem, SessionStep } from './sessionDesk';
import type { SessionsCopy } from './sessionsCopy';

/** Why ground is refused, by what a person calls it. `overlap`: a session stands there; null is one this person is not in. */
export type GroundReason = { reason: 'water' | 'edge' } | { reason: 'site'; site: FixedSiteKind } | { reason: 'overlap'; name: string | null };

const SITES: Readonly<Record<FixedSiteKind, keyof SessionsCopy>> = {
    town: 'groundTown', hq: 'groundHq', kiosks: 'groundKiosks', city: 'groundCity', yard: 'groundYard',
};

export const reasonOf = (refusal: GroundRefusal): GroundReason =>
    refusal.reason !== 'taken' ? refusal
        : refusal.by.site ? { reason: 'site', site: refusal.by.site } : { reason: 'overlap', name: refusal.by.name };

export function groundText(why: GroundReason, copy: AgentWorldCopy): string {
    switch (why.reason) {
        case 'water': return copy.groundWater;
        case 'edge': return copy.groundEdge;
        case 'site': return copy[SITES[why.site]];
        case 'overlap': return why.name === null ? copy.groundOthers : fillTemplate(copy.groundSession, { name: why.name });
    }
}

const PROBLEMS: Readonly<Record<Exclude<SessionProblem['code'], 'ground'>, keyof SessionsCopy>> = {
    noRoom: 'sessionNoRoom', failed: 'sessionFailed', session_running: 'sessionRunningProblem', session_changed: 'sessionChanged',
    session_area_overlap: 'groundOthers', session_too_large: 'sessionTooLarge', session_not_active: 'sessionNotActive',
};

/** `lit`: the ground is on show, lit where it is open. */
export function problemText(problem: SessionProblem, copy: AgentWorldCopy, lit = false): string {
    if (problem.code !== 'ground') return copy[PROBLEMS[problem.code]];
    const reason = groundText(problem.why, copy);
    return lit ? fillTemplate(copy.sessionChooseGreen, { reason }) : reason;
}

const STEPS: Readonly<Record<SessionStep['kind'], keyof SessionsCopy>> = {
    moved: 'sessionDidMove', resized: 'sessionDidResize', takenOff: 'sessionDidTakeOff', edited: 'sessionDidEdit', merged: 'sessionDidMerge', deleted: 'sessionDidDelete',
};

export const stepText = ({ kind, title }: SessionStep, copy: AgentWorldCopy): string => fillTemplate(copy[STEPS[kind]], { name: title });

/** What the outline says under the session's name: its size and what stopped it, or why it may not stand there. */
export function aimText({ area, refusal, stoppedBy }: SessionAim, copy: AgentWorldCopy): string {
    if (refusal) return groundText(reasonOf(refusal), copy);
    const size = fillTemplate(copy.sessionSize, { w: Math.round(area.w), h: Math.round(area.h) });
    return stoppedBy ? `${size} · ${fillTemplate(copy.sessionStops, { reason: groundText(reasonOf(stoppedBy), copy) })}` : size;
}
