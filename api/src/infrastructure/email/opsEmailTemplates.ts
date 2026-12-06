/**
 * Registry entries for the data-driven mails: the vendor-health ops alert, the BYO
 * credential alert, the scheduled report digest and the weekly release digest.
 * Pure composers keyed by template id — see `emailTemplateRegistry`.
 */

import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { cta, fill, greeting, MUTED, p } from './emailChrome';
import {
  alertTableHeaders, humanizeKey, renderKvTable, renderReportSections, TD,
} from './emailReportSections';
import type { EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

/** Operational alert to a configured on-call address. The subject stays machine-shaped
 *  (vendor=status) on purpose: it is grepped, routed and deduped by tooling, so it must
 *  not vary by the recipient's language. */
const llmHealthAlert: EmailComposer<'llmHealthAlert'> = (copy, { changes, timestampIso }) => {
  const rows = changes.map((c) => {
    const transition = `${c.previousStatus ?? 'n/a'} → ${c.currentStatus}`;
    const failed = c.failedModels.length > 0
      ? `<br><span style="font-size:12px;color:#64748b">${copy.llmHealth.failedModels} `
        + `${c.failedModels.map(escapeHtml).join(', ')}</span>`
      : '';
    const okOf = fill(copy.llmHealth.okOfProbed, { Ok: c.okCount, Probed: c.probedCount });
    return `
      <tr>
        <td style="${TD}"><strong>${escapeHtml(c.vendor)}</strong></td>
        <td style="${TD}">${escapeHtml(transition)}</td>
        <td style="${TD}">${escapeHtml(okOf)}${failed}</td>
      </tr>`;
  }).join('');

  const headers = alertTableHeaders([copy.llmHealth.columnVendor, copy.llmHealth.columnStatus, copy.llmHealth.columnModels]);

  return {
    subject: `[Builderforce] LLM vendor health changed — ${changes.map((c) => `${c.vendor}=${c.currentStatus}`).join(', ')}`,
    body: p(fill(copy.llmHealth.intro, { Count: changes.length }))
      + p(escapeHtml(fill(copy.llmHealth.runAt, { Timestamp: timestampIso })), 'font-size:12px;color:#64748b')
      + `
      <table style="border-collapse:collapse;width:100%;margin-top:12px">
        <thead>
          <tr style="background:#f8fafc">${headers}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`
      + p(
        `${copy.llmHealth.reviewLine} <a href="https://builderforce.ai/admin?tab=usage">/admin?tab=usage</a>.`,
        'font-size:13px;color:#64748b;margin-top:20px',
      ),
  };
};

/** Tells a CUSTOMER that the account they connected stopped serving their runs. Localized
 *  subject, unlike the ops alert: nothing routes or dedupes on it. */
const byoCredentialAlert: EmailComposer<'byoCredentialAlert'> = (copy, { rows, timestampIso }, to) => {
  const remediationFor = (reason: string): string =>
    reason === 'not_entitled' ? copy.byoCredential.remedyNotEntitled
    : reason === 'capacity' ? copy.byoCredential.remedyCapacity
    : reason === 'unresolved' ? copy.byoCredential.remedyUnresolved
    : copy.byoCredential.remedyRejected;

  const tableRows = rows.map((r) => {
    // `status: 0` means the stored credential failed before any request went out, so
    // printing "HTTP 0" would be a lie — show the vendor alone in that case.
    const observed = r.status > 0 ? `${escapeHtml(r.vendor)} — HTTP ${r.status}` : escapeHtml(r.vendor);
    const detail = r.detail
      ? `<br><span style="font-size:12px;color:#64748b">${escapeHtml(r.detail.slice(0, 300))}</span>`
      : '';
    return `
      <tr>
        <td style="${TD}"><strong>${escapeHtml(r.provider)}</strong></td>
        <td style="${TD}">${observed}${detail}</td>
        <td style="${TD}">${escapeHtml(remediationFor(r.reason))}</td>
      </tr>`;
  }).join('');

  const headers = alertTableHeaders([
    copy.byoCredential.columnProvider, copy.byoCredential.columnObserved, copy.byoCredential.columnAction,
  ]);

  return {
    subject: fill(copy.byoCredential.subject, { Providers: rows.map((r) => r.provider).join(', ') }),
    body: p(fill(copy.byoCredential.intro, { Count: rows.length }))
      + p(copy.byoCredential.impact)
      + p(escapeHtml(fill(copy.byoCredential.checkedAt, { Timestamp: timestampIso })), 'font-size:12px;color:#64748b')
      + `
      <table style="border-collapse:collapse;width:100%;margin-top:12px">
        <thead>
          <tr style="background:#f8fafc">${headers}</tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>`
      + p(
        `<a href="https://builderforce.ai/settings/integrations">${escapeHtml(copy.byoCredential.cta)}</a>`,
        'margin-top:20px',
      )
      + p(escapeHtml(copy.byoCredential.quietNote), 'font-size:12px;color:#64748b'),
    vars: { Email: to },
  };
};

/** The report's summary/kpis object as a key/value table plus type-specific sections. */
const report: EmailComposer<'report'> = (copy, { subject, report: data }) => {
  const kv = (data.summary ?? data.kpis ?? {}) as Record<string, unknown>;
  const summaryTable = renderKvTable(kv);
  const sections = renderReportSections(data, copy);
  const reportType = escapeHtml(humanizeKey(String(data.reportType ?? 'report')));
  return {
    subject,
    body: p(fill(copy.report.intro, { ReportType: reportType }))
      + (summaryTable || (sections ? '' : p(copy.report.noData, 'color:#64748b')))
      + sections
      + `
      <p style="text-align:center; margin: 24px 0 8px;">
        <a href="https://builderforce.ai/pmo" class="button">${copy.report.cta}</a>
      </p>`,
  };
};

/** Badge colors per category — inline (email clients ignore <style> classes). */
const DIGEST_BADGE: Record<'new' | 'improvement' | 'fix', string> = {
  new: 'background:#eef2ff;color:#4338ca;',
  improvement: 'background:#ecfdf5;color:#047857;',
  fix: 'background:#fffbeb;color:#b45309;',
};

/** LIFECYCLE (product_updates): the caller supplies the unsubscribeUrl this template is obliged to render. */
const releaseDigest: EmailComposer<'releaseDigest'> = (copy, { name, items, appBaseUrl, unsubscribeUrl }, to) => {
  // Titles/bodies are operator-authored marketing data (same untranslated-data
  // boundary as the report digest) — escaped here, never re-escaped by render().
  const sections = items.map((item) => {
    const category = (item.category in DIGEST_BADGE ? item.category : 'improvement') as keyof typeof DIGEST_BADGE;
    const badge = `<span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.4px;`
      + `text-transform:uppercase;border-radius:9999px;padding:2px 10px;${DIGEST_BADGE[category]}">`
      + `${copy.releaseDigest.categories[category]}</span>`;
    const paragraphs = (item.body ?? '')
      .split(/\n{2,}/)
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => `<p style="margin:0 0 10px;color:#334155">${escapeHtml(para)}</p>`)
      .join('');
    return `
      <div style="margin:0 0 22px;padding:0 0 18px;border-bottom:1px solid #e2e8f0">
        <p style="margin:0 0 6px">${badge}
          <span style="font-size:12px;color:#94a3b8;margin-left:6px">v${escapeHtml(item.version)}</span></p>
        <p style="margin:0 0 8px;font-size:17px;font-weight:700;color:#0f172a">${escapeHtml(item.title)}</p>
        ${paragraphs}
      </div>`;
  }).join('');

  return {
    subject: copy.releaseDigest.subject,
    body: greeting(copy, Boolean(name))
      + p(fill(copy.releaseDigest.intro, { Count: items.length }))
      + sections
      + cta(`{{AppUrl}}/?whatsnew=1`, copy.releaseDigest.cta)
      + p(copy.releaseDigest.outro, MUTED),
    vars: { RecipientName: name || to, AppUrl: appBaseUrl },
    unsubscribeUrl,
  };
};

export const OPS_EMAIL_TEMPLATES: Pick<
  EmailTemplateRegistry,
  'llmHealthAlert' | 'byoCredentialAlert' | 'report' | 'releaseDigest'
> = { llmHealthAlert, byoCredentialAlert, report, releaseDigest };
