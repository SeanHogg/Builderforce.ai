// ── Gathered inputs (produced by AuditRunner.buildContext) ────────────────────

/** One connected repo, reduced to the boolean/scalar signals a scan needs. */
export interface ScannedRepo {
  provider: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  /** Whether the tree listing succeeded (false → repo could not be read). */
  read: boolean;
  hasCi: boolean;
  hasTests: boolean;
  hasReadme: boolean;
  hasLicense: boolean;
  hasSecurityPolicy: boolean;
  hasDependencyManifest: boolean;
  hasLockfile: boolean;
  hasCodeowners: boolean;
  hasContributing: boolean;
  /** Count of files that look like committed secrets/keys (heuristic). */
  suspectedSecrets: number;
  /** Total files discovered in the (capped) tree. */
  fileCount: number;

  // ── Privacy / data-law path signals (GDPR, CCPA/CPRA, CAN-SPAM) ──────────────
  /** A privacy policy page/document (privacy-policy, privacy.md, /privacy route). */
  hasPrivacyPolicy: boolean;
  /** A terms-of-service / terms-of-use document. */
  hasTermsOfService: boolean;
  /** A dedicated cookie policy document (distinct from the privacy policy). */
  hasCookiePolicy: boolean;
  /** A cookie/consent banner or consent-management component. */
  hasCookieConsent: boolean;
  /** An unsubscribe route/handler or List-Unsubscribe wiring (CAN-SPAM). */
  hasUnsubscribe: boolean;
  /** A self-service data export / DSAR "download my data" surface (portability). */
  hasDataExport: boolean;
  /** A self-service account deletion / right-to-erasure surface. */
  hasDataDeletion: boolean;
  /** A data-retention / purge / TTL routine for aging out stored data. */
  hasRetentionPolicy: boolean;
  /** A user-facing privacy-rights intake and appeal workflow. */
  hasRightsRequestWorkflow: boolean;
  /** Global Privacy Control / Sec-GPC or equivalent universal opt-out handling. */
  hasUniversalOptOut: boolean;
  /** Data Processing Addendum or processor-contract artifact. */
  hasDpa: boolean;
  /** Public or governed vendor/subprocessor inventory. */
  hasSubprocessorRegister: boolean;
  /** Record of processing, PII inventory, or data-flow map. */
  hasDataInventory: boolean;
  /** DPIA, privacy impact assessment, ADMT risk assessment, or AI impact assessment. */
  hasImpactAssessment: boolean;
  /** Personal-data incident / breach response procedure. */
  hasPrivacyIncidentResponse: boolean;
  /** Clear notice that a user is interacting with AI or that AI processes data. */
  hasAiTransparency: boolean;
  /** Human-review, contest, appeal, or profiling opt-out implementation. */
  hasAutomatedDecisionSafeguards: boolean;
  /** Child/minor age gate, parental-consent, or teen-safety implementation. */
  hasMinorSafety: boolean;
  /** Cross-border transfer mechanism, SCC, UK addendum, or transfer assessment. */
  hasTransferSafeguards: boolean;
  /** Accessibility statement, WCAG audit/config, or automated accessibility checks. */
  hasAccessibilityEvidence: boolean;
  /**
   * What reading the FILES proved, for the five controls a path cannot establish.
   *
   * A key is present only when a candidate file was actually opened for it, so
   * `false` means "inspected and the proof was not there" and ABSENT means
   * "nobody looked" — two different facts that the score treats differently.
   */
  verifiedPrivacy?: Partial<Record<PrivacyContentSignal, boolean>>;
}

/**
 * The five privacy signals a FILE PATH cannot actually establish.
 *
 * A route called `/privacy/delete-account` that flips a `deleted` boolean, a
 * consent banner that renders after the analytics tag has already loaded, an
 * unsubscribe handler that answers 200 and writes nothing — each of these scores
 * identically to a working implementation when the evidence is the path alone.
 * That is the whole defect: the audit reported a control as PRESENT because
 * somebody named a file after it.
 *
 * These five were chosen because they are the ones where the gap between "exists"
 * and "works" is both common and legally consequential, and because each has a
 * proof that is visible in the source without executing it.
 */
export type PrivacyContentSignal =
  | 'cookieConsentGatesTrackers'
  | 'deletionRemovesData'
  | 'exportProducesData'
  | 'unsubscribeSuppresses'
  | 'retentionPurges';

/**
 * What to read, and what counts as proof.
 *
 * `candidates` selects the files worth opening out of a repo's tree; `proof` is
 * what their content must contain. Both are deliberately broad — this decides
 * whether a control is CONFIRMED, and a miss degrades to the old path-only
 * reading rather than to a false negative, so the cost of being generous is a
 * score that stays where it already was.
 */
export const PRIVACY_CONTENT_PROBES: ReadonlyArray<{
  signal: PrivacyContentSignal;
  candidates: RegExp;
  proof: RegExp;
}> = [
  {
    signal: 'cookieConsentGatesTrackers',
    candidates: /(cookie[-_]?(consent|banner)|consent[-_]?(banner|manager|gate|mode)|gdpr[-_]?consent|cookiebot|onetrust|osano|klaro)/i,
    // Proof that consent DECIDES something: a consent-mode update, a gate on
    // loading a tag, or a stored denied/granted state a tracker reads.
    proof: /(consent['"\]\s*,\s*['"]update|gtag\(\s*['"]consent|analytics_storage|ad_storage|denied|granted|hasConsent|consentGiven|if\s*\([^)]*consent[^)]*\)[\s\S]{0,200}(script|gtag|fbq|analytics|track))/i,
  },
  {
    signal: 'deletionRemovesData',
    candidates: /(delete[-_]?account|account[-_]?deletion|erasure|gdpr[-_]?delete|data[-_]?deletion|forget[-_]?me|right[-_]?to[-_]?(be[-_]?forgotten|erasure))/i,
    // Proof that it DELETES: a destructive statement or an ORM delete. A status
    // flag alone is a soft delete, which is exactly what erasure is not.
    proof: /(\bDELETE\s+FROM\b|\.delete\s*\(|deleteMany|destroy\s*\(|drop\s*\(|anonymi[sz]e|scrub|purge)/i,
  },
  {
    signal: 'exportProducesData',
    candidates: /(data[-_]?export|export[-_]?data|download[-_]?(my[-_]?)?data|dsar|data[-_]?portability|export[-_]?account)/i,
    // Proof that it hands back a FILE of records: a download disposition, a
    // serialisation, or an archive — not a page that says a copy will be emailed.
    proof: /(content-disposition|attachment;\s*filename|application\/(json|zip|csv)|JSON\.stringify|createReadStream|toCsv|new\s+Blob|Response\s*\([^)]*json)/i,
  },
  {
    signal: 'unsubscribeSuppresses',
    candidates: /(unsubscribe|opt[-_]?out|list[-_]?unsubscribe|email[-_]?preferences|manage[-_]?subscription)/i,
    // Proof that the answer is DURABLE: a suppression list write or a status
    // change, rather than a confirmation page and nothing behind it.
    proof: /(suppress|unsubscribed|opt[-_]?out(ed)?\s*[:=]|status\s*[:=]\s*['"](unsubscribed|opted_out)|INSERT\s+INTO\s+\w*suppress|List-Unsubscribe)/i,
  },
  {
    signal: 'retentionPurges',
    candidates: /(retention|purge|data[-_]?ttl|expire[-_]?(records|data)|prune[-_]?(logs|data)|cleanup[-_]?(job|cron))/i,
    // Proof that the schedule ACTS: a delete bounded by an age comparison.
    proof: /((\bDELETE\s+FROM\b|\.delete\s*\(|deleteMany)[\s\S]{0,300}(older|interval|cutoff|retention|before|lt\s*\(|<\s*now)|cutoff[\s\S]{0,200}(\bDELETE\b|\.delete\s*\())/i,
  },
];

/** How many files a single repo may be opened for. A privacy pass must not turn
 *  into a full source download: five reads answer all five probes when the repo
 *  is organised at all, and the pass degrades to path-only when it is not. */
export const PRIVACY_PROBE_FILE_BUDGET = 8;

/**
 * Choose which files to open, from a repo's path list. PURE, so the selection is
 * testable without a git connection.
 *
 * One candidate per signal first, so a repo with fifty unsubscribe templates
 * cannot spend the whole budget proving one control and leave the other four
 * unverified — the failure mode a naive `filter().slice()` would have.
 */
export function selectPrivacyProbeFiles(paths: readonly string[]): string[] {
  const chosen: string[] = [];
  const source = paths.filter((p) => /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|java|php|sql|html|vue|svelte)$/i.test(p));
  for (const probe of PRIVACY_CONTENT_PROBES) {
    const hit = source.find((p) => probe.candidates.test(p) && !chosen.includes(p));
    if (hit) chosen.push(hit);
  }
  // Spend whatever is left on second candidates, worst-covered signal first.
  for (const probe of PRIVACY_CONTENT_PROBES) {
    if (chosen.length >= PRIVACY_PROBE_FILE_BUDGET) break;
    const hit = source.find((p) => probe.candidates.test(p) && !chosen.includes(p));
    if (hit) chosen.push(hit);
  }
  return chosen.slice(0, PRIVACY_PROBE_FILE_BUDGET);
}

/**
 * Decide, from file CONTENT, which controls are actually implemented. PURE.
 *
 * A signal is present in the result only when at least one candidate file was
 * read for it — the difference between "inspected and disproved" and "not
 * inspected" is load-bearing in the score, and collapsing them to `false` would
 * penalise every repo the reader could not open.
 */
export function privacyContentSignals(
  files: ReadonlyArray<{ path: string; content: string }>,
): Partial<Record<PrivacyContentSignal, boolean>> {
  const out: Partial<Record<PrivacyContentSignal, boolean>> = {};
  for (const probe of PRIVACY_CONTENT_PROBES) {
    const relevant = files.filter((f) => probe.candidates.test(f.path));
    if (!relevant.length) continue;
    out[probe.signal] = relevant.some((f) => probe.proof.test(f.content));
  }
  return out;
}

export interface GovernanceSignal {
  total: number;
  implemented: number;
}

export interface PlanningSignal {
  objectives: number;
  keyResults: number;
  initiatives: number;
  hasVisionDoc: boolean;
  hasRoadmap: boolean;
}

export interface AuditScanContext {
  projectId: number;
  projectName: string;
  reposConfigured: number;
  repos: ScannedRepo[];
  governance?: GovernanceSignal;
  planning?: PlanningSignal;
}
