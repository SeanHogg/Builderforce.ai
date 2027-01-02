/** Merging, deleting and bringing back a session, on this deployment's storage and rooms. */
import { SessionWork } from '../application/creation/sessionWork';
import type { Env } from '../env';
import type { Db } from '../infrastructure/database/connection';
import { createSessionNews } from '../infrastructure/relay/sessionNews';
import { createSessionMergeStore } from '../infrastructure/repositories/SessionMergeRepository';
import { createSessionRemovalStore } from '../infrastructure/repositories/SessionRemovalRepository';

export const sessionWorkFor = (db: Db) => (env: Env): SessionWork =>
  new SessionWork(db, env, { merges: createSessionMergeStore(db), removals: createSessionRemovalStore(db), news: createSessionNews(env) });
