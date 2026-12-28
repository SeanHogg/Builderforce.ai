import { legalTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * legal built-in tools — the `legal` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { amendActiveLegalDoc, getActiveLegalDoc, getLegalCurrent, isLegalDocType, publishLegalDoc } from '../../legal/legalDocsService';
import { str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { assertLegalWrite } from './shared';

export const LEGAL_TOOLS: BuiltinTool[] = [
  // ---- Legal documents (platform Terms of Use / Privacy Policy) ----
  //  These rows are PLATFORM-GLOBAL (no tenant scope): one active `terms` and one
  //  active `privacy` for the whole platform. Reading is public info; WRITES are
  //  gated to a platform superadmin (assertLegalWrite) because a single row backs
  //  every tenant's legal pages. Writes go through the SAME service the admin UI
  //  and public /legal endpoints use — no logic drift. The Brain, being an LLM,
  //  drafts/improves the Markdown itself and passes it to legal.set / legal.publish.
  { ...definitions['legal.get'], run: async (ctx, a) => {
      if (a.docType != null) {
        if (!isLegalDocType(a.docType)) throw new Error('docType must be "terms" or "privacy"');
        return getActiveLegalDoc(ctx.db, a.docType);
      }
      return getLegalCurrent(ctx.db);
    } },
  {
    ...definitions['legal.set'],
    run: async (ctx, a) => {
      await assertLegalWrite(ctx);
      if (!isLegalDocType(a.docType)) throw new Error('docType must be "terms" or "privacy"');
      return amendActiveLegalDoc(ctx.db, a.docType, {
        content: str(a.content),
        title: a.title != null ? str(a.title) : undefined,
        version: a.version != null ? str(a.version) : undefined,
      }, ctx.userId ?? null, ctx.env);
    },
  },
  {
    ...definitions['legal.publish'],
    run: async (ctx, a) => {
      await assertLegalWrite(ctx);
      if (!isLegalDocType(a.docType)) throw new Error('docType must be "terms" or "privacy"');
      return publishLegalDoc(
        ctx.db,
        a.docType,
        { version: str(a.version), content: str(a.content), title: a.title != null ? str(a.title) : undefined },
        ctx.userId ?? null,
        ctx.env,
      );
    },
  },
];
