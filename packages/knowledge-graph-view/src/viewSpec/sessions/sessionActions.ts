/**
 * What a person does to a session, once they have decided: written through the host, kept as a step that can be taken back, and the
 * next task begun. The panel, the ground and the list all call these, so an action means the same wherever it was asked for.
 */

import type { SessionArea, SessionContents } from '@builderforce/creation-canvas-contract';
import type { SessionManagement, SessionOutcome } from './sessionManagement';
import { areaWith, type GroundTask, type SessionAim, type SessionDesk, type SessionProblem, type SessionStep } from './sessionDesk';
import { inHand, planSessionMerge, standingOf } from './sessionMoves';
import type { SetAreaOutcome, WorldSessionEntry, WorldSessions } from './worldSessions';

/** The sessions of a host that can change them. */
export type ManagedSessions = WorldSessions & { manage: SessionManagement };
export const isManaged = (sessions: WorldSessions | undefined): sessions is ManagedSessions => sessions?.manage !== undefined;

/** What the host stores for it now: nothing while the placement rule gives its place. */
function storedArea({ stand }: WorldSessionEntry): SessionArea | null {
    if (stand.on === 'ground') return stand.auto ? null : stand.area;
    return stand.on === 'off' ? { off: true } : null;
}

const entryOf = (sessions: WorldSessions, id: string): WorldSessionEntry | undefined => sessions.list.find((entry) => entry.id === id);

/** Writes, and says what went wrong. True when it is done. */
async function done(desk: SessionDesk, act: () => Promise<SessionOutcome | SetAreaOutcome>): Promise<boolean> {
    const outcome = await desk.write(act);
    if (!outcome) return false;
    if (!outcome.ok) desk.report(problemOf(outcome));
    return outcome.ok;
}

function problemOf(refused: Extract<SessionOutcome | SetAreaOutcome, { ok: false }>): SessionProblem {
    switch (refused.reason) {
        case 'overlap': return { code: 'ground', why: { reason: 'overlap', name: refused.by?.title ?? null } };
        case 'site': return { code: 'ground', why: { reason: 'site', site: refused.site } };
        case 'water': case 'edge': return { code: 'ground', why: { reason: refused.reason } };
        default: return { code: refused.reason };
    }
}

/** The outline is where the session goes: a new one is started there, one that stands already moves or is resized to it. */
export async function settleHere(sessions: ManagedSessions, task: GroundTask, aim: SessionAim): Promise<boolean> {
    const { desk } = sessions.manage, hand = inHand(task, sessions);
    if (!hand || aim.refusal) return false;
    const area = areaWith(aim.area, hand.hue);
    if (task.kind === 'place') {
        const made = await desk.write(() => sessions.manage.create({ title: task.title, area }));
        if (!made) return false;
        if (!made.ok) { desk.report({ code: made.reason }); return false; }
        desk.start({ kind: 'resize', id: made.id, fresh: true });
        return true;
    }
    const entry = entryOf(sessions, task.id);
    if (!entry) return false;
    const before = storedArea(entry), resized = hand.area !== null && (area.w !== hand.area.w || area.h !== hand.area.h);
    if (!await done(desk, () => sessions.setArea(task.id, area))) { if (task.kind === 'resize') desk.point(null); return false; }
    desk.did({ kind: resized ? 'resized' : 'moved', id: task.id, title: entry.title, before });
    desk.point(null);
    if (task.kind === 'move') desk.stop();
    return true;
}

/** The person is done with its size: a session that was only just placed is entered with its chat open. */
export function finishResize(sessions: ManagedSessions, { id, fresh }: { id: string; fresh?: boolean | undefined }): void {
    sessions.manage.desk.stop();
    if (fresh) sessions.manage.openChat(id);
}

export async function editSession(sessions: ManagedSessions, id: string, next: { title: string; hue: number }): Promise<boolean> {
    const { manage } = sessions, { desk } = manage, entry = entryOf(sessions, id);
    if (!entry) return false;
    const before = storedArea(entry), area = standingOf(sessions, id)?.stand.area;
    const renamed = next.title !== entry.title, recoloured = area !== undefined && area.hue !== next.hue;
    if (renamed && !await done(desk, () => manage.rename(id, next.title))) return false;
    if (recoloured && !await done(desk, () => sessions.setArea(id, areaWith(area, next.hue)))) {
        // The name is taken: what can be put back is the name alone.
        if (renamed) desk.did({ kind: 'edited', id, title: next.title, name: entry.title, before });
        return false;
    }
    if (renamed || recoloured) desk.did({ kind: 'edited', id, title: next.title, name: entry.title, before });
    desk.start({ kind: 'details', id, section: 'objects' });
    return true;
}

export async function takeOffGround(sessions: ManagedSessions, id: string): Promise<boolean> {
    const { desk } = sessions.manage, entry = entryOf(sessions, id);
    if (!entry || !await done(desk, () => sessions.setArea(id, { off: true }))) return false;
    desk.did({ kind: 'takenOff', id, title: entry.title, before: storedArea(entry) });
    desk.stop();
    return true;
}

export async function deleteSession(sessions: ManagedSessions, { id, title }: { id: string; title: string }): Promise<boolean> {
    const { manage } = sessions, { desk } = manage;
    if (!await done(desk, () => manage.remove(id))) return false;
    desk.did({ kind: 'deleted', id, title });
    desk.stop();
    return true;
}

/** Merges the two as they were shown: `read` is what was told of each, and one that changed since is refused by the host. */
export async function mergeNow(
    sessions: ManagedSessions, ids: readonly [string, string], keep: string, read: ReadonlyMap<string, SessionContents>,
): Promise<boolean> {
    const { manage } = sessions, { desk } = manage, plan = planSessionMerge(sessions, ids, keep);
    if (!plan) { desk.report({ code: 'noRoom' }); return false; }
    const { target, source, kept, area, shift } = plan, stamps = { target: read.get(target.id)?.stamp, source: read.get(source.id)?.stamp };
    if (!stamps.target || !stamps.source) { desk.report({ code: 'failed' }); return false; }
    const merged = await desk.write(() => manage.merge(target.id, {
        sourceSessionId: source.id, keepNameOf: kept.id, area, shift, stamps: { target: stamps.target!, source: stamps.source! },
    }));
    if (!merged) return false;
    if (!merged.ok) { desk.report({ code: merged.reason }); return false; }
    desk.did({ kind: 'merged', id: target.id, title: kept.title, mergeId: merged.mergeId });
    desk.stop();
    return true;
}

/** A session as it stood: the host keeps nothing for one the placement rule placed. */
const putBack = (sessions: ManagedSessions, id: string, before: SessionArea | null) => sessions.setArea(id, before);

/** Takes one step back. One that cannot be taken back any more stays, with the reason. */
export async function undoStep(sessions: ManagedSessions, step: SessionStep): Promise<boolean> {
    const { manage } = sessions, { desk } = manage;
    const undone = await done(desk, async () => {
        switch (step.kind) {
            case 'merged': return manage.unmerge(step.id, step.mergeId);
            case 'deleted': return manage.restore(step.id);
            case 'edited': {
                const named = entryOf(sessions, step.id)?.title === step.name ? { ok: true as const } : await manage.rename(step.id, step.name);
                return named.ok ? putBack(sessions, step.id, step.before) : named;
            }
            default: return putBack(sessions, step.id, step.before);
        }
    });
    if (undone) desk.undone(step);
    return undone;
}

/**
 * Begins the merge of two sessions: which name to keep, and the outline of what they become. For whoever lets a person choose two (the
 * list, the ground, the Build bar's Session mode). False when these two cannot be merged; the reason is then told.
 */
export function startSessionMerge(sessions: WorldSessions, first: string, second: string): boolean {
    if (!isManaged(sessions) || first === second) return false;
    const { desk } = sessions.manage, both = [first, second].map((id) => entryOf(sessions, id));
    if (both.some((entry) => entry?.running)) { desk.report({ code: 'session_running' }); return false; }
    if (both.some((entry) => !entry?.canEdit || entry.onDevice)) { desk.report({ code: 'session_not_active' }); return false; }
    if (!planSessionMerge(sessions, [first, second], first)) { desk.report({ code: 'noRoom' }); return false; }
    desk.start({ kind: 'merge', ids: [first, second], keep: first });
    return true;
}
