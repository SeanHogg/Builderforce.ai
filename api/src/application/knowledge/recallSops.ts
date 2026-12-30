/**
 * SOP recall for the compile primitive.
 *
 * The diagnostic → improvement-agent compiler ({@link compileFromDiagnostic})
 * used to lower a maturity report into steps with no grounding in the org's own
 * documented practice. This module recalls the tenant's published Standard
 * Operating Procedures / Process docs from `knowledge_documents` and BM25-ranks
 * them against the diagnostic subject, so the compiled agent is grounded in how
 * the organization ACTUALLY works — not generic advice.
 *
 * Ranking goes through the API's one lexical retrieval seam (`retrieveLexical`,
 * shared with {@link agentKnowledge}), scoped to the caller's tenant twice over: in
 * the SQL (`scopedToTenant`) and again per row inside the retriever, so a row from
 * another tenant can never be recalled even if the read is ever widened.
 */
import { retrieveLexical } from '@builderforce/agent-tools/recall';
import { eq, inArray, desc } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { knowledgeDocuments } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { knowledgeText } from './documentText';

export interface SopRecallHit {
  id: string;
  title: string;
  docType: string;
  excerpt: string;
}

/** How many SOPs are recalled and grounded into a compiled diagnostic agent. */
export const SOP_RECALL_TOP_K = 4;

/** SOP/Process docs only — plain reference docs are excluded from grounding. */
const SOP_DOC_TYPES = ['sop', 'process'] as const;

/** Clip a doc body to a grounding-sized excerpt (whole words, no mid-word cut). */
function excerpt(text: string, max = 600): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, clean.lastIndexOf(' ', max) || max)}…`;
}

/**
 * Recall the tenant's published SOP/Process docs most relevant to `query`.
 *
 * Not read-through cached: compile is a low-frequency, user-initiated action and
 * grounding must reflect the LATEST published SOPs, so a bounded direct read
 * (published sop/process docs only, capped corpus) is correct over a cache that
 * could serve stale procedure. Returns [] when the query is empty or nothing
 * overlaps — the caller degrades to ungrounded compilation.
 */
export async function recallSops(
  db: Db,
  tenantId: number,
  query: string,
  topK: number = SOP_RECALL_TOP_K,
  docTypes: readonly string[] = SOP_DOC_TYPES,
): Promise<SopRecallHit[]> {
  if (!query.trim()) return [];

  const rows = await db
    .select({
      id: knowledgeDocuments.id,
      tenantId: knowledgeDocuments.tenantId,
      title: knowledgeDocuments.title,
      docType: knowledgeDocuments.docType,
      summary: knowledgeDocuments.summary,
      content: knowledgeDocuments.content,
    })
    .from(knowledgeDocuments)
    .where(
      scopedToTenant(
        knowledgeDocuments,
        tenantId,
        eq(knowledgeDocuments.status, 'published'),
        inArray(knowledgeDocuments.docType, docTypes as string[]),
      ),
    )
    .orderBy(desc(knowledgeDocuments.updatedAt))
    .limit(200);

  if (rows.length === 0) return [];

  const byId = new Map(rows.map((r) => [r.id, r]));
  const passages = retrieveLexical(
    query,
    rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      text: `${r.title}\n${r.summary ?? ''}\n${knowledgeText(r.content ?? '')}`,
    })),
    { topK, scope: { tenantId } },
  );

  return passages
    .map((p) => byId.get(p.id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      id: r.id,
      title: r.title,
      docType: r.docType,
      excerpt: excerpt(knowledgeText(r.content ?? r.summary ?? '')),
    }));
}
