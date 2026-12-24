import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Legal documents service — the SINGLE source of truth for reading, amending,
 * publishing and AI-enhancing the platform's Terms of Use / Privacy Policy.
 *
 * Legal docs are PLATFORM-GLOBAL (no tenant scope): there is exactly one active
 * `terms` and one active `privacy` row for the whole platform. This module used
 * to be copy-pasted into authRoutes (public read) AND adminRoutes (superadmin
 * CRUD); both now call these helpers, and the built-in MCP catalog reuses the
 * same amend/publish path so the Brain writes go through identical logic + guards.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { legalDocuments, legalDocumentVersions } from '../../infrastructure/database/schema';
import type { Env } from '../../env';
import { ideProxy, newTraceId, readProxyChoice } from '../llm/LlmProxyService';
import { logTrace } from '../llm/traceLogger';
import { invalidateActiveTermsVersion } from './termsAcceptance';
import {
  BUILDERFORCE_PRIVACY_POLICY,
  BUILDERFORCE_TERMS_OF_USE,
  LEGAL_POLICY_VERSION,
  TERMS_OF_USE_VERSION,
} from './defaultLegalDocuments';

export const LEGAL_DOC_TYPES = ['terms', 'privacy'] as const;
export type LegalDocType = (typeof LEGAL_DOC_TYPES)[number];

export function isLegalDocType(value: unknown): value is LegalDocType {
  return value === 'terms' || value === 'privacy';
}

export const LEGAL_DOC_LABELS: Record<LegalDocType, string> = {
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
};

export type LegalDocResponse = {
  documentType: LegalDocType;
  version: string;
  title: string;
  content: string;
  publishedAt: string;
};

export type LegalDocVersion = {
  id: number;
  documentType: LegalDocType;
  version: string;
  title: string;
  content: string;
  /** `draft` is a reviewed-but-unpublished version (e.g. migration 1219's
   *  session-recording disclosure): never active, never accepted. */
  changeKind: 'publish' | 'amend' | 'draft';
  changedBy: string | null;
  createdAt: string;
};

/**
 * Snapshot a legal doc write into the version-history table. Called on every
 * publish and amend so the full audit trail survives (an amend overwrites the
 * active `legal_documents` row in place, so without this its prior text is lost).
 * Best-effort: a history-write failure must never break the primary write.
 */
async function recordLegalVersion(
  db: Db,
  docType: LegalDocType,
  snapshot: { version: string; title: string; content: string },
  changeKind: 'publish' | 'amend',
  changedBy: string | null,
): Promise<void> {
  try {
    await db.insert(legalDocumentVersions).values({
      documentType: docType,
      version: snapshot.version,
      title: snapshot.title,
      content: snapshot.content,
      changeKind,
      changedBy,
    });
  } catch (error) {
    // History is an audit convenience; never fail the legal write over it.
  
    reportCaughtError(error, { source: "application/legal/legalDocsService.ts", operation: "recordLegalVersion" });
  }
}

/**
 * Read the version history for legal docs (newest first). Pass a docType to scope
 * to Terms or Privacy; omit for both. Bounded result set.
 */
export async function getLegalHistory(db: Db, docType?: LegalDocType, limit = 100): Promise<LegalDocVersion[]> {
  const rows = await db
    .select()
    .from(legalDocumentVersions)
    .where(docType ? eq(legalDocumentVersions.documentType, docType) : undefined)
    .orderBy(desc(legalDocumentVersions.createdAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  return rows.map((r) => ({
    id: r.id,
    documentType: r.documentType as LegalDocType,
    version: r.version,
    title: r.title,
    content: r.content,
    changeKind: r.changeKind === 'amend' || r.changeKind === 'draft' ? r.changeKind : 'publish',
    changedBy: r.changedBy ?? null,
    createdAt: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
  }));
}

/** Typed error so route/MCP callers can map to an HTTP status (or a Brain-facing message). */
export class LegalDocError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'LegalDocError';
  }
}

const DEFAULT_LEGAL: Record<LegalDocType, Omit<LegalDocResponse, 'documentType'>> = {
  terms: {
    version: TERMS_OF_USE_VERSION,
    title: 'Terms of Use for BuilderForce.ai',
    content: BUILDERFORCE_TERMS_OF_USE,
    publishedAt: new Date(0).toISOString(),
  },
  privacy: {
    version: LEGAL_POLICY_VERSION,
    title: 'Privacy Policy for BuilderForce.ai',
    content: BUILDERFORCE_PRIVACY_POLICY,
    publishedAt: new Date(0).toISOString(),
  },
};

/**
 * Strip a wrapping Markdown code fence (```markdown … ``` or bare ``` … ```) that
 * an LLM or a paste sometimes wraps a whole document in — so the STORED value is
 * clean prose for every consumer (public render, exports, Copy), not just one path.
 * Idempotent: already-clean prose passes through unchanged.
 */
export function stripMarkdownFence(raw: string): string {
  const s = raw.trim();
  const fence = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n?```$/i.exec(s);
  return (fence ? fence[1] ?? s : s).trim();
}

export async function getActiveLegalDoc(db: Db, documentType: LegalDocType): Promise<LegalDocResponse> {
  const [doc] = await db
    .select({
      version: legalDocuments.version,
      title: legalDocuments.title,
      content: legalDocuments.content,
      publishedAt: legalDocuments.publishedAt,
    })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.documentType, documentType), eq(legalDocuments.isActive, true)))
    .orderBy(desc(legalDocuments.publishedAt))
    .limit(1);

  if (!doc) return { documentType, ...DEFAULT_LEGAL[documentType] };

  return {
    documentType,
    version: doc.version,
    title: doc.title,
    content: doc.content,
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : new Date().toISOString(),
  };
}

/** Read BOTH active docs (the shape the /legal/current endpoints and MCP `legal.get` return). */
export async function getLegalCurrent(db: Db): Promise<{ terms: LegalDocResponse; privacy: LegalDocResponse }> {
  const [terms, privacy] = await Promise.all([getActiveLegalDoc(db, 'terms'), getActiveLegalDoc(db, 'privacy')]);
  return { terms, privacy };
}

/**
 * Publish a NEW version and make it the active document (the old active row is
 * deactivated). The version must not already exist for this docType.
 */
export async function publishLegalDoc(
  db: Db,
  docType: LegalDocType,
  input: { version: string; title?: string; content: string },
  publishedBy: string | null,
  env?: Env,
): Promise<LegalDocResponse> {
  const label = LEGAL_DOC_LABELS[docType];
  const version = input.version?.trim();
  const content = stripMarkdownFence(input.content ?? '');
  const title = input.title?.trim() || label;

  if (!version) throw new LegalDocError('version is required', 400);
  if (!content) throw new LegalDocError('content is required', 400);

  const [existing] = await db
    .select({ id: legalDocuments.id })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.documentType, docType), eq(legalDocuments.version, version)))
    .limit(1);
  if (existing) throw new LegalDocError(`${label} version ${version} already exists`, 409);

  await db
    .update(legalDocuments)
    .set({ isActive: false, updatedAt: sql`now()` })
    .where(and(eq(legalDocuments.documentType, docType), eq(legalDocuments.isActive, true)));

  await db.insert(legalDocuments).values({
    documentType: docType,
    version,
    title,
    content,
    isActive: true,
    publishedBy,
  });

  await recordLegalVersion(db, docType, { version, title, content }, 'publish', publishedBy);

  // The auth middlewares read the active terms version from cache on every
  // request — a publish that skipped this would keep serving the OLD version
  // until the TTL lapsed, so nobody would be prompted to re-accept.
  if (docType === 'terms') await invalidateActiveTermsVersion(env);

  return getActiveLegalDoc(db, docType);
}

/**
 * Amend the currently-active document in place — edit title/content (and
 * optionally the version) WITHOUT minting a new version. A changed version must
 * not collide with another row.
 */
export async function amendActiveLegalDoc(
  db: Db,
  docType: LegalDocType,
  input: { version?: string; title?: string; content: string },
  amendedBy: string | null = null,
  env?: Env,
): Promise<LegalDocResponse> {
  const label = LEGAL_DOC_LABELS[docType];
  const version = input.version?.trim();
  const content = stripMarkdownFence(input.content ?? '');
  const title = input.title?.trim() || label;

  if (!content) throw new LegalDocError('content is required', 400);

  const [active] = await db
    .select({ id: legalDocuments.id, version: legalDocuments.version })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.documentType, docType), eq(legalDocuments.isActive, true)))
    .orderBy(desc(legalDocuments.publishedAt))
    .limit(1);

  if (!active) {
    // No active doc yet (fresh platform): publishing IS the amend — mint the row.
    return publishLegalDoc(
      db,
      docType,
      { version: version || DEFAULT_LEGAL[docType].version, title, content },
      amendedBy,
      env,
    );
  }

  if (version && version !== active.version) {
    const [clash] = await db
      .select({ id: legalDocuments.id })
      .from(legalDocuments)
      .where(and(eq(legalDocuments.documentType, docType), eq(legalDocuments.version, version)))
      .limit(1);
    if (clash) throw new LegalDocError(`${label} version ${version} already exists`, 409);
  }

  const nextVersion = version || active.version;
  await db
    .update(legalDocuments)
    .set({ title, content, version: nextVersion, updatedAt: sql`now()` })
    .where(eq(legalDocuments.id, active.id));

  await recordLegalVersion(db, docType, { version: nextVersion, title, content }, 'amend', amendedBy);

  // An amend can bump the version string, which is exactly what the acceptance
  // gate compares — invalidate for the same reason publish does.
  if (docType === 'terms') await invalidateActiveTermsVersion(env);

  return getActiveLegalDoc(db, docType);
}

/**
 * AI-enhance a legal document through the shared LLM gateway. Returns clean
 * GitHub-flavored Markdown (fence-stripped). When `content` is empty it drafts a
 * complete document from scratch for the docType; otherwise it revises the given
 * text, honouring an optional plain-language `instruction`.
 */
export async function enhanceLegalContent(
  env: Env,
  executionCtx: ExecutionContext | undefined,
  opts: {
    docType: LegalDocType;
    content: string;
    instruction?: string;
    title?: string;
    tenantId?: number | null;
    userId?: string | null;
    requestIp?: string | null;
    origin?: string | null;
    userAgent?: string | null;
  },
): Promise<string> {
  const label = LEGAL_DOC_LABELS[opts.docType];
  const existing = (opts.content ?? '').trim();

  const system =
    `You are a senior technology lawyer drafting the "${label}" for Fix Faster LLC, a Michigan limited liability company doing business as BuilderForce.ai, with mailing address 6513 Basswood Dr., Troy, MI 48098, an AI coding ` +
    `agent and B2B AI gateway platform. Produce a clear, professional, plain-English ${label} as GitHub-flavored ` +
    `Markdown. Use a top-level "# ${label}" heading, an "**Effective Date:**" line, then well-structured numbered ` +
    `sections (Definitions, Acceptable Use, Accounts, ${opts.docType === 'privacy' ? 'Data We Collect, How We Use Data, Data Sharing, Retention, Your Rights (GDPR/CCPA), ' : 'Intellectual Property, User Content, Fees, Termination, Disclaimers, Limitation of Liability, '}Governing Law, Contact). ` +
    `Be specific and legally coherent, cover GDPR and CCPA where relevant, and NEVER leave drafting placeholders — ` +
    `use the confirmed company name, Michigan formation, BuilderForce.ai DBA, and Troy mailing address above. Output ONLY the Markdown ` +
    `document: no preamble, no commentary, no code fence.`;

  const instruction = opts.instruction?.trim();
  const userMsg = existing
    ? `Revise and improve the following ${label}${instruction ? ` according to this instruction: "${instruction}"` : ', tightening the language and filling any gaps'}.` +
      `${opts.title ? `\nTitle: ${opts.title}` : ''}\n\n--- Current document ---\n${existing}`
    : `Draft a complete ${label} from scratch${instruction ? ` following this instruction: "${instruction}"` : ''}.` +
      `${opts.title ? `\nTitle: ${opts.title}` : ''}`;

  const traceId = newTraceId();
  const requestBody = {
    messages: [
      { role: 'system' as const, content: system },
      { role: 'user' as const, content: userMsg },
    ],
    stream: false as const,
    temperature: 0.3,
  };

  let result;
  try {
    // Operator-internal: only the superadmin legal route (`adminRoutesLegal`) drafts the
    // platform's own Terms/Privacy, so a stalled free pool may fall back to operator money.
    result = await ideProxy(env, {
      operatorFundedOverflow: { reason: "superadmin-only drafting of the platform's own legal documents" },
    }).complete(requestBody, undefined, traceId);
  } catch (err) {
    throw new LegalDocError(err instanceof Error ? err.message : 'AI generation failed', 502);
  }

  const choice = await readProxyChoice(result);
  const cleaned = stripMarkdownFence(choice.content);
  // Traced AFTER the choice is parsed so the row carries what the model actually
  // returned — logging before the read is what left `response_body` null here. No
  // `executionCtx` guard: an internal caller without a request context still gets a
  // trace, best-effort, rather than silently none.
  logTrace(env, executionCtx, {
    traceId,
    surface: 'legal-ai',
    tenantId: opts.tenantId ?? null,
    userId: opts.userId ?? null,
    result,
    usage: result.usage ?? null,
    streamed: false,
    requestIp: opts.requestIp ?? null,
    origin: opts.origin ?? null,
    userAgent: opts.userAgent ?? null,
    requestBody: requestBody as unknown as Record<string, unknown>,
    responseBody: { content: choice.content, finishReason: choice.finishReason },
    errorMessage: cleaned ? null : 'AI returned an empty document',
  });

  if (!cleaned) throw new LegalDocError('AI returned an empty document', 502);
  return cleaned;
}
