import { named } from './named.js';
import { N, obj } from '../builtinToolSchema.js';

export const chatDiagnosticsToolCatalog = named({
  'chats.diagnostics': {
    description:
      'The latest captured diagnostics for a Brain chat (verdict, likely cause, token/tool pressure, errors, staffing summary) — read this to learn why a previous run did not finish or did not dispatch anyone before repeating it. '
      + 'Captures are snapshots and can have been taken while a run was still executing. Check capturedAt and running before inferring anything about the current run. '
      + 'Pass limit > 1 to see whether the same cause is recurring rather than a one-off. '
      + 'An empty list means no capture has been stored for this chat — that is not evidence the run succeeded.',
    parameters: obj({ chatId: N, limit: N }, ['chatId']),
    mutates: false,
  },
});
