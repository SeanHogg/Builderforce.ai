/**
 * Export routes — /api/exports
 *
 * Turn a Brain capability reply into a real Office file, so a Document or a
 * Slides chat produces something usable outside the chat instead of markdown the
 * user has to reformat by hand.
 *
 *   POST /docx   { markdown, title? }          → .docx  (Document capability)
 *   POST /pdf    { markdown, title? }          → .pdf   (any document-shaped kind)
 *   POST /pptx   { markdown, title? }          → .pptx  (Slides capability)
 *   POST /xlsx   { columns, rows, title? }     → .xlsx  (Spreadsheet capability)
 *
 * `.pdf` joined them once there was a writer for it: the board used to answer
 * "Download PDF" by opening the browser's print dialog, which is not a file an
 * agent can attach, store as a run artifact, or reproduce for two people the
 * same way. CSV stays a client-side save with no round-trip — the model already emits a
 * ```csv fence and the browser can write those bytes itself. `.xlsx` is here
 * because it is a zip of XML parts, not a line of text: it is Excel's NATIVE
 * container, and CSV loses the header band, the column widths and every cell's
 * type on the way out.
 *
 * Stateless — nothing is persisted and nothing is read, so there is no cache or
 * invalidation surface (unlike /api/decks, which stores generated decks in R2).
 *
 * ── THE EXPORT SOURCES ─────────────────────────────────────────────────────
 *   GET /sources               the tabular sources this caller may pull  [member]
 *   GET /sources/:id?format=   one source as csv|json|html|xlsx           [source's own gate]
 *
 * Every tabular download in the api (insights, member metrics, the audit
 * report, tax, the CapEx/OpEx spine, the operator audit log and permission
 * matrix) is a registered source (`application/export/exportSources.ts`) and
 * is served here and at its historical path by the SAME adapter
 * (`exportSourceRoute.ts`). These need a real session: unlike the stateless
 * renders above, a source READS workspace data, so the guest allowance below
 * does not apply to them.
 */

import { Hono, type Context, type Next } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { optionalTenantId } from '../middleware/tenantContext';
import { getClientIp } from '../middleware/requestClaims';
import type { Env, HonoEnv } from '../../env';
import { consumeGuestAllowance } from '../../application/guest/guestDailyCounter';
import { guestIdentityFromRequest } from '../../application/guest/guestToken';
import { GUEST_EXPORT_LIMITS } from '../../domain/tenant/guestLimits';
import {
  MAX_DOCX_SOURCE_BYTES,
  MAX_MARKDOWN_CHARS,
  MAX_XLSX_COLUMNS,
  MAX_XLSX_ROWS,
  type DocxTheme,
  type PdfTheme,
  type XlsxCell,
  DocumentError,
  DocxSourceUnusableError,
} from '@builderforce/document-contract';
import { requestDocuments } from '../../application/documents/requestDocuments';
import { toXlsxCell } from '../../application/export/exportSource';
import { slugify } from '@builderforce/creation-canvas-contract';
import { downloadResponse, DOWNLOAD_FORMATS } from '../../application/export/exportDownload';
import { getExportSource, listExportSources } from '../../application/export/exportSources';
import { canPullTenantSource, serveExportSource } from './exportSourceRoute';
import { superAdminMiddleware } from '../middleware/superAdminMiddleware';
import { parseBody, z } from './requestBody';

const DOCX_CT = DOWNLOAD_FORMATS.docx.contentType;
const PPTX_CT = DOWNLOAD_FORMATS.pptx.contentType;
const XLSX_CT = DOWNLOAD_FORMATS.xlsx.contentType;
const PDF_CT = DOWNLOAD_FORMATS.pdf.contentType;

// `markdown` / `columns` stay optional so `readBody` / `readSheet` still answer their
// own "… is required"; `theme` is read defensively by `readDocxTheme` / `readPdfTheme`.
const ExportBody = z.object({
  markdown: z.string().nullish(),
  title: z.string().nullish(),
  theme: z.unknown().optional(),
  subtitle: z.string().nullish(),
  footer: z.string().nullish(),
  sourceFileKey: z.string().nullish(),
});
type ExportBody = z.infer<typeof ExportBody>;
const SheetBody = z.object({
  columns: z.unknown().optional(),
  rows: z.unknown().optional(),
  title: z.string().nullish(),
});
type SheetBody = z.infer<typeof SheetBody>;

/** Validate + normalize the shared request body (markdown + a filename-safe title). */
function readBody(body: ExportBody): { error: string } | { markdown: string; title: string; name: string } {
  const markdown = (body.markdown ?? '').trim();
  if (!markdown) return { error: 'markdown is required' };
  if (markdown.length > MAX_MARKDOWN_CHARS) return { error: 'markdown too large' };
  const title = (body.title ?? '').trim().slice(0, 200);
  return { markdown, title, name: slugify(title || 'export', { maxLength: 60, fallback: 'export' }) };
}

const HEX6 = /^#?[0-9a-f]{6}$/i;

function readDocxTheme(value: unknown): DocxTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const row = value as Record<string, unknown>;
  return {
    ...(typeof row.accent === 'string' && HEX6.test(row.accent) ? { accent: row.accent } : {}),
    ...(row.font === 'sans' || row.font === 'serif' || row.font === 'mono' ? { font: row.font } : {}),
    ...(row.density === 'compact' || row.density === 'comfortable' || row.density === 'spacious' ? { density: row.density } : {}),
    ...(row.columns === 1 || row.columns === 2 ? { columns: row.columns } : {}),
  };
}

/** The PDF writer takes the same theme vocabulary as the .docx writer plus a
 *  second brand colour, so one `theme` object drives both containers. */
function readPdfTheme(value: unknown): PdfTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const row = value as Record<string, unknown>;
  return {
    ...(typeof row.accent === 'string' && HEX6.test(row.accent) ? { accent: row.accent } : {}),
    ...(typeof row.secondary === 'string' && HEX6.test(row.secondary) ? { secondary: row.secondary } : {}),
    ...(row.font === 'sans' || row.font === 'serif' || row.font === 'mono' ? { font: row.font } : {}),
    ...(row.density === 'compact' || row.density === 'comfortable' || row.density === 'spacious' ? { density: row.density } : {}),
  };
}


/** Validate + normalize a sheet payload into the writer's positional shape. */
function readSheet(body: SheetBody): { error: string } | { columns: string[]; rows: XlsxCell[][]; title: string; name: string } {
  const columns = (Array.isArray(body.columns) ? body.columns : []).map((column) => String(column ?? '')).slice(0, MAX_XLSX_COLUMNS);
  if (!columns.length) return { error: 'columns are required' };
  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length > MAX_XLSX_ROWS) return { error: 'too many rows' };
  const rows = rawRows.map((row) => Array.isArray(row) ? row.map(toXlsxCell) : columns.map(() => null));
  const title = (body.title ?? '').trim().slice(0, 200);
  return { columns, rows, title, name: slugify(title || 'sheet', { maxLength: 60, fallback: 'sheet' }) };
}

/**
 * The `.docx` a document was IMPORTED from, when it has one.
 *
 * `'foreign'` is a real authorization failure and must refuse — a storage key is
 * a guessable string, and handing back somebody else's document because they
 * pasted its key is the one outcome this route cannot have. Everything else —
 * no key, no tenant (a signed guest, who has no R2 of their own), storage that
 * is not configured, an object that has since been swept — resolves to `null`
 * and the export regenerates. A missing source is a lost SOURCE, not a lost
 * download.
 */
async function docxSourceBytes(c: Context<HonoEnv>, key: string | null | undefined): Promise<Uint8Array | null | 'foreign'> {
  const sourceFileKey = (key ?? '').trim();
  if (!sourceFileKey) return null;
  const tenantId = optionalTenantId(c);
  if (!tenantId) return null;
  if (!sourceFileKey.startsWith(`${tenantId}/`)) return 'foreign';
  if (!c.env.UPLOADS) return null;
  const stored = await c.env.UPLOADS.get(sourceFileKey);
  if (!stored || stored.size > MAX_DOCX_SOURCE_BYTES) return null;
  return new Uint8Array(await stored.arrayBuffer());
}

function fileResponse(bytes: Uint8Array, filename: string, contentType: string): Response {
  return downloadResponse(bytes, { filename, contentType });
}

/**
 * A tenant OR a signed guest — either may render a file here.
 *
 * These renders read nothing and persist nothing: the markdown or the rows come
 * in on the request and the bytes go straight back out. The credential therefore
 * exists to BOUND an open compute endpoint, not to scope data — and the person
 * who most needs the file is the logged-out visitor who just filled a board and
 * has nowhere to put it. Requiring a tenant meant a guest's "Download Word"
 * silently produced markdown instead.
 *
 * A guest is charged against its own UTC-day allowance (visitor + IP), the same
 * mechanic guest research uses. No guest token at all falls through to the
 * tenant check, so an authenticated request is unaffected.
 */
async function exportAccess(c: Context<HonoEnv>, next: Next): Promise<Response | void> {
  const guest = await guestIdentityFromRequest(c.req.raw, c.env.JWT_SECRET);
  if (!guest) return authMiddleware(c, next);
  const ip = getClientIp(c);
  const allowance = await consumeGuestAllowance(c.env as Env, 'guestexport', guest.visitorId, ip, {
    visitorDailyLimit: GUEST_EXPORT_LIMITS.exportsDailyLimit,
    ipDailyLimit: GUEST_EXPORT_LIMITS.ipExportsDailyLimit,
  });
  if (!allowance.allowed) {
    // 429, not 402: a guest has no plan to upgrade, so the next step is signing
    // up. `terminal` so the client falls back to its own format rather than
    // retrying a ceiling that will not move until tomorrow.
    return c.json({
      error: allowance.reason === 'ip'
        ? 'This device has reached its free download limit for today. Sign up free to keep going.'
        : `You've used your ${allowance.limit} free downloads for today. Sign up free to keep going.`,
      code: 'guest_export_limit_reached',
      reason: allowance.reason,
      limit: allowance.limit,
      terminal: true,
    }, 429);
  }
  return next();
}

export function createExportRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // ── Export sources — real sessions only, each source's own declared gate ──
  // Registered BEFORE the guest-allowance middleware is attached to the render
  // paths, and that middleware is scoped to those paths, so a source request
  // never spends (or is refused by) a guest's daily download allowance.
  router.get('/sources', authMiddleware, (c) => {
    const role = c.get('role') as string | undefined;
    const sources = listExportSources()
      .filter((s) => s.scope === 'tenant' && canPullTenantSource(role, s))
      .map((s) => ({ id: s.id, label: s.label, formats: s.formats }));
    return c.json({ sources });
  });

  router.get('/sources/:id', async (c) => {
    const source = getExportSource(c.req.param('id'));
    if (!source) return c.json({ error: 'Unknown export source' }, 404);
    // A platform source is the operator's (cross-tenant) and takes the superadmin
    // gate; a tenant source takes the tenant session. Same gates as its
    // historical path, chosen from the source's declared scope.
    const gate = source.scope === 'platform' ? superAdminMiddleware : authMiddleware;
    // A gate that refuses returns its own response (the terms-acceptance 428);
    // otherwise the download lands on `c.res`.
    const early = (await gate(c, async () => { c.res = await serveExportSource(c, source); })) as Response | undefined;
    return early ?? c.res;
  });

  for (const path of ['/docx', '/pdf', '/pptx', '/xlsx']) router.use(path, exportAccess);

  /**
   * TWO PATHS, AND THE DIFFERENCE IS WHETHER THIS DOCUMENT EVER HAD A SOURCE.
   *
   * A document that arrived as a dropped `.docx` is EDITED: its own package is
   * reopened and the new body is written into `word/document.xml`, so what comes
   * back keeps the theme, the numbering and the section layout of the file the
   * person started from. A document that was written here — a Brain reply, a
   * canvas note — has no package to edit and is REGENERATED from the theme.
   *
   * A source that cannot be opened falls back to regenerating rather than
   * failing: the export must always end with a real file.
   */
  router.post('/docx', async (c) => {
    const body = await parseBody(c, ExportBody);
    const parsed = readBody(body);
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    const source = await docxSourceBytes(c, body.sourceFileKey);
    if (source === 'foreign') return c.json({ error: 'That document does not belong to this workspace' }, 403);
    const documents = requestDocuments(c);
    const title = parsed.title ? { title: parsed.title } : {};
    if (source) {
      try {
        const bytes = await documents.render({ format: 'docx', useSource: true, ...title, content: { markdown: parsed.markdown } }, source);
        return fileResponse(bytes, `${parsed.name}.docx`, DOCX_CT);
      } catch (error) {
        if (!(error instanceof DocxSourceUnusableError)) throw error;
      }
    }
    const bytes = await documents.render({
      format: 'docx', ...title, theme: readDocxTheme(body.theme), content: { markdown: parsed.markdown },
    });
    return fileResponse(bytes, `${parsed.name}.docx`, DOCX_CT);
  });

  router.post('/pdf', async (c) => {
    const body = await parseBody(c, ExportBody);
    const parsed = readBody(body);
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    const subtitle = (body.subtitle ?? '').trim().slice(0, 200);
    const footer = (body.footer ?? '').trim().slice(0, 200);
    const bytes = await requestDocuments(c).render({
      format: 'pdf',
      ...(parsed.title ? { title: parsed.title } : {}),
      ...(subtitle ? { subtitle } : {}),
      ...(footer ? { footer } : {}),
      theme: readPdfTheme(body.theme),
      content: { markdown: parsed.markdown },
    });
    return fileResponse(bytes, `${parsed.name}.pdf`, PDF_CT);
  });

  router.post('/pptx', async (c) => {
    const parsed = readBody(await parseBody(c, ExportBody));
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    try {
      const bytes = await requestDocuments(c).render({
        format: 'pptx',
        ...(parsed.title ? { title: parsed.title } : {}),
        content: { markdown: parsed.markdown },
      });
      return fileResponse(bytes, `${parsed.name}.pptx`, PPTX_CT);
    } catch (err) {
      // Only a render the service could not complete is the caller's 400; an unreachable service propagates.
      if (err instanceof DocumentError &&err.code === 'RENDER_FAILED') return c.json({ error: err.message }, 400);
      throw err;
    }
  });

  router.post('/xlsx', async (c) => {
    const parsed = readSheet(await parseBody(c, SheetBody));
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    const bytes = await requestDocuments(c).render({
      format: 'xlsx',
      content: { sheets: [{ ...(parsed.title ? { title: parsed.title } : {}), columns: parsed.columns, rows: parsed.rows }] },
    });
    return fileResponse(bytes, `${parsed.name}.xlsx`, XLSX_CT);
  });

  return router;
}
