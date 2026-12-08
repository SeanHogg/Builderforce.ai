/**
 * legal built-in tools — the `legal` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { amendActiveLegalDoc, getActiveLegalDoc, getLegalCurrent, isLegalDocType, publishLegalDoc } from '../../legal/legalDocsService';
import { obj, S, str } from '../builtinToolSchema';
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
  { tool: 'legal.get', mutates: false, description: 'Get the active platform legal documents (Terms of Use + Privacy Policy) — version, title and full Markdown content. Pass docType ("terms" | "privacy") for just one.', parameters: obj({ docType: S }), run: async (ctx, a) => {
      if (a.docType != null) {
        if (!isLegalDocType(a.docType)) throw new Error('docType must be "terms" or "privacy"');
        return getActiveLegalDoc(ctx.db, a.docType);
      }
      return getLegalCurrent(ctx.db);
    } },
  {
    tool: 'legal.set', mutates: true,
    description: 'Amend the ACTIVE legal document in place (no new version unless you change `version`). Use this to edit the current Terms of Use or Privacy Policy. docType and content (full Markdown) are required; title and version are optional. Superadmin only.',
    parameters: obj({ docType: S, content: S, title: S, version: S }, ['docType', 'content']),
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
    tool: 'legal.publish', mutates: true,
    description: 'Publish a NEW version of a legal document and make it the active one (the old version is retired). docType, version (must be new, e.g. "1.1.0") and content (full Markdown) are required; title optional. Superadmin only.',
    parameters: obj({ docType: S, version: S, content: S, title: S }, ['docType', 'version', 'content']),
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
