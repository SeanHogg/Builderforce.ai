/**
 * The insert of a `model_artifacts` row whose outcome is always one of three: the row (also one found
 * because the insert's answer was lost), {@link RegistrationRejectedError} (there is no row, so its files
 * may go) or {@link RegistrationUnknownError} (there may be one, now or shortly, so they must stay).
 *
 * Neither error carries the insert's own as `cause`. drizzle's names the SQL and every parameter (the
 * manifest, the creator), and a database outage in the chain keeps an error from being reported
 * (`reportCaughtError`). The reason is in the message instead: the SQLSTATE and the innermost error's text.
 */
import { errorMessageOf } from '../../domain/shared/errors';
import { pgErrorOf } from '../../infrastructure/database/uniqueViolation';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ArtifactRecord, ArtifactRepository, NewArtifactRecord } from './artifactRepository';

const SOURCE = 'modelArtifacts.artifactRegistration';
const UNIQUE_VIOLATION = '23505';

/**
 * The SQLSTATEs that say the statement ran and wrote nothing, or never ran: bad data (22), a constraint (23),
 * syntax or access (42), no resources (53), a program limit (54), and a serialization failure or a deadlock.
 * A lost connection (08), an unknown completion (40003), a shutdown (57), or no SQLSTATE at all does not say so.
 */
const REJECTED = /^(?:(?:2[23]|42|5[34])[0-9A-Z]{3}|40001|40P01)$/;

/** The database refused the row: there is none, and none is coming. */
export class RegistrationRejectedError extends Error {
  override readonly name = 'RegistrationRejectedError';
}

/** The insert failed without a refusal, and no row was found (or the lookup failed): it may still commit. */
export class RegistrationUnknownError extends Error {
  override readonly name = 'RegistrationUnknownError';
}

const MAX_CAUSE_DEPTH = 5;

/** Why a statement failed: its SQLSTATE and the innermost error's message, never drizzle's own (SQL and parameters). */
function reasonOf(error: unknown): string {
  let inner = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && inner instanceof Error && inner.cause != null; depth += 1) inner = inner.cause;
  const message = errorMessageOf(inner);
  const code = pgErrorOf(error)?.code;
  return `${code ? `${code}: ` : ''}${message.startsWith('Failed query:') ? 'the query failed' : message}`;
}

/**
 * Insert the row. When the insert throws, the row is looked up by its prefix first: one found was
 * committed by a statement whose answer was lost, or by another caller of this tenant (a unique
 * conflict), and is returned. Finding none proves nothing by itself, because the insert may commit after
 * the lookup: only the database's refusal does.
 */
export async function insertOrFind(repo: Pick<ArtifactRepository, 'findByPrefix' | 'insert'>, record: NewArtifactRecord): Promise<ArtifactRecord> {
  try {
    return await repo.insert(record);
  } catch (err) {
    const context = { tenantId: record.tenantId, artifactId: record.id };
    const code = pgErrorOf(err)?.code ?? '';
    let registered: ArtifactRecord | null;
    try {
      registered = await repo.findByPrefix(record.tenantId, record.r2Prefix);
    } catch (lookupErr) {
      reportCaughtError(new Error(reasonOf(lookupErr)), { source: SOURCE, operation: 'findRegistered', context, level: 'warning' });
      throw new RegistrationUnknownError(`the artifact may be registered (insert: ${reasonOf(err)}; lookup: ${reasonOf(lookupErr)})`);
    }
    if (registered) {
      // A refusal beside a row that exists is an earlier send, or another caller: no answer was lost.
      if (code !== UNIQUE_VIOLATION && !(err instanceof RegistrationRejectedError)) reportCaughtError(new Error(reasonOf(err)), { source: SOURCE, operation: 'registerAnswerLost', context, level: 'warning' });
      return registered;
    }
    if (err instanceof RegistrationRejectedError) throw err;
    if (REJECTED.test(code)) throw new RegistrationRejectedError(`the artifact was not registered (${reasonOf(err)})`);
    throw new RegistrationUnknownError(`the artifact may still be registered (insert: ${reasonOf(err)}; lookup: no row yet)`);
  }
}
