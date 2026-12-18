/**
 * What you get AFTER "publish" — putting it on your domain, and seeing who came.
 * (Its data — tables, sign-ins, server functions — lives in the IDE's Database view.)
 *
 *   <SiteDomainPanel>   your own domain: coming soon, and the ask is counted (HOST-G016)
 *   <SiteTrafficPanel>  whether anyone actually came
 *
 * Each panel decides its OWN visibility: none of them takes a `canShow` prop,
 * and each returns null when the project has no published site. That keeps the
 * host (the Publish tab) from having to know any of their preconditions.
 *
 * All colour comes from theme tokens so both schemes work, and every layout is
 * fluid — these render inside a narrow IDE side panel as often as a wide page.
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  siteDomainApi,
  siteTrafficApi,
  type CustomDomainComingSoon,
  type SiteTrafficSummary,
} from '@/lib/growthApi';
import { useFormat } from "@/i18n/useFormat";
import { faultText } from '@/lib/apiClient';
import { StatTile } from '@/components/ui/StatTile';
import { RoleGate } from '@/components/RoleGate';
// ---------------------------------------------------------------------------
// Shared chrome
// ---------------------------------------------------------------------------

const card: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-lg)',
  padding: 'clamp(12px, 3vw, 20px)',
  marginTop: 16,
};

const button: React.CSSProperties = {
  padding: '8px 14px',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-primary, var(--bg-elevated))',
  fontSize: 14,
  cursor: 'pointer',
  minHeight: 36,
};

const primaryButton: React.CSSProperties = {
  ...button,
  background: 'var(--accent)',
  borderColor: 'var(--accent)',
  color: 'var(--text-on-accent)',
};

const muted: React.CSSProperties = { margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)' };

// ---------------------------------------------------------------------------
// Domain
// ---------------------------------------------------------------------------

/**
 * Custom domains are COMING SOON (HOST-G016: no Cloudflare for SaaS on the $0
 * platform, so a platform-hosted domain could never get a certificate).
 *
 * "Use your own domain" records that this person wants it — once per person,
 * server-side, so the operator can count the demand — and the panel answers
 * with the coming-soon state and the address the site is live on meanwhile.
 * Someone who already asked sees that state straight away.
 */
export function SiteDomainPanel({ projectId }: { projectId: number }) {
  const t = useTranslations('site.domain');
  const [state, setState] = useState<CustomDomainComingSoon | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    siteDomainApi.get(projectId)
      .then((next) => { if (!cancelled) setState(next); })
      .catch(() => { if (!cancelled) setState(null); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [projectId]);

  const askForDomain = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setState(await siteDomainApi.registerInterest(projectId));
    } catch (e) {
      setError(faultText(e, t('genericError')));
    } finally {
      setBusy(false);
    }
  }, [projectId, t]);

  // No published site → nothing to put a domain on. The panel hides itself
  // rather than making the Publish tab decide.
  if (!loaded || !state) return null;

  return (
    <section style={card} aria-labelledby="site-domain-heading" data-testid="site-domain-panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 id="site-domain-heading" style={{ margin: 0, fontSize: 15, color: 'var(--text-primary, var(--bg-elevated))' }}>
          {t('title')}
        </h3>
        {state.interested && (
          <span style={{
            border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--accent)',
            borderRadius: 'var(--radius-full)', padding: '2px 10px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap',
          }}>
            {t('comingSoonBadge')}
          </span>
        )}
      </div>

      {state.interested ? (
        <div role="status" data-testid="site-domain-coming-soon">
          <p style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 600, color: 'var(--text-primary, var(--bg-elevated))' }}>
            {t('comingSoonTitle')}
          </p>
          <p style={muted}>{t('comingSoonBody')}</p>
          <p style={muted}>
            {t('liveAt')}{' '}
            <a href={state.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', overflowWrap: 'anywhere' }}>
              {state.url}
            </a>
          </p>
        </div>
      ) : (
        <>
          <p style={{ ...muted, margin: '6px 0 12px' }}>{t('description')}</p>
          {/* DEVELOPER+, mirroring the route's editor gate: a viewer sees the button
              disabled with the required role, never a missing feature. */}
          <RoleGate capability="site.requestCustomDomain">
            <button type="button" style={primaryButton} disabled={busy} onClick={() => { void askForDomain(); }}>
              {t('useOwnDomain')}
            </button>
          </RoleGate>
        </>
      )}

      {error && (
        <p role="alert" style={{ marginTop: 10, fontSize: 13, color: 'var(--danger-text)' }}>{error}</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Traffic
// ---------------------------------------------------------------------------

export function SiteTrafficPanel({ projectId }: { projectId: number }) {
  const t = useTranslations('site.traffic');
  const fmt = useFormat();
  const [summary, setSummary] = useState<SiteTrafficSummary | null>(null);
  const [days, setDays] = useState<7 | 30 | 90>(30);

  useEffect(() => {
    let cancelled = false;
    siteTrafficApi.get(projectId, days)
      .then((s) => { if (!cancelled) setSummary(s); })
      .catch(() => { if (!cancelled) setSummary(null); });
    return () => { cancelled = true; };
  }, [projectId, days]);

  if (!summary) return null;

  const peak = Math.max(1, ...summary.days.map((d) => d.pageViews));

  return (
    <section style={card} aria-labelledby="site-traffic-heading">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 id="site-traffic-heading" style={{ margin: 0, fontSize: 15, color: 'var(--text-primary, var(--bg-elevated))' }}>
          {t('title')}
        </h3>
        <div style={{ display: 'flex', gap: 4 }}>
          {([7, 30, 90] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setDays(option)}
              aria-pressed={days === option}
              style={{
                ...button,
                padding: '4px 10px',
                minHeight: 30,
                fontSize: 12,
                background: days === option ? 'var(--accent)' : 'var(--surface-2)',
                color: days === option ? 'var(--text-on-accent)' : 'var(--text-primary, var(--bg-elevated))',
                borderColor: days === option ? 'var(--accent)' : 'var(--border)',
              }}
            >
              {t('window', { days: option })}
            </button>
          ))}
        </div>
      </div>

      <div style={{
        display: 'grid', gap: 10, marginTop: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(7rem, 1fr))',
      }}>
        <StatTile label={t('views')} value={fmt.number(summary.totals.pageViews)} />
        <StatTile label={t('visitors')} value={fmt.number(summary.totals.visitors)} />
        <StatTile label={t('assets')} value={fmt.number(summary.totals.assetHits)} />
      </div>

      {summary.days.length > 0 && (
        // A sparkline rather than a chart library: the question here is "is the
        // line going up", and a dependency-free bar row answers it at any width.
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 48, marginTop: 14 }}
          role="img" aria-label={t('sparklineLabel')}>
          {[...summary.days].reverse().map((day) => (
            <div
              key={day.day}
              title={`${day.day}: ${day.pageViews}`}
              style={{
                flex: 1,
                minWidth: 2,
                height: `${Math.max(4, (day.pageViews / peak) * 100)}%`,
                background: 'var(--accent)',
                borderRadius: 'var(--radius-sm)',
                opacity: 0.85,
              }}
            />
          ))}
        </div>
      )}

      <p style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
        {t('approximate')}
      </p>
    </section>
  );
}

