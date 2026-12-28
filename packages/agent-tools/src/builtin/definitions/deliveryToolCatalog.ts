import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const deliveryToolCatalog = named({
  'tickets.pending_changes': {
    description:
      'Answer "which tickets have code that has NOT landed on the base branch?" for a project — the ticket property to read INSTEAD of shelling out to git. '
      + 'Compares each ticket\'s branch against its base and returns one state per ticket: '
      + '`abandoned` (commits exist but the PR was CLOSED without merging — looks finished, is not), '
      + '`unmerged` (commits exist and no PR was ever opened), '
      + '`in_review` (commits exist behind an open/draft PR), '
      + '`landed` (the PR merged — nothing outstanding), '
      + '`none` (no branch, or nothing ahead of base), '
      + '`unknown` (the branch could not be read — NOT a claim that it is clean). '
      + 'Each row carries `hasPendingChanges`, `aheadCount` and a `reason` sentence naming the evidence. '
      + 'By default only tickets WITH pending changes are returned; pass includeSettled=true for the full picture. '
      + 'Filter with projectId (required) and optionally status. Do NOT enumerate branches with run_command to answer this — that is what this tool replaces.',
    parameters: obj({ projectId: N, status: S, includeSettled: B, limit: N }, ['projectId']),
    mutates: false,
  },
});
