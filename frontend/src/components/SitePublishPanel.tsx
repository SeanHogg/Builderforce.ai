/**
 * Designer "Publish" panel — deploy the built app to a subdomain.
 *
 * The heavy lifting (mount → install → `npm run build` → capture dist) is the
 * `onBuild` callback supplied by the IDE (it owns the file contents + the
 * in-browser runtime). This panel owns the subdomain UI, the upload, and the result.
 */
import { Icon } from '@/components/ui/Icon';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { deployDeclineKey, fetchSite, getDeployTargets, publishSite, type DeployTargetAvailability, type SiteInfo } from '@/lib/siteApi';
import { formatBytes } from '@builderforce/format-bytes';
import { GitHubDeployPanel } from './builder/GitHubDeployPanel';
import { SiteDomainPanel, SiteTrafficPanel } from './site/SiteGrowthPanels';
import { ProjectAppPanel } from './apps/ProjectAppPanel';
import { SiteReleasePanel } from './site/SiteReleasePanel';
import { DeployRunsPanel } from './site/DeployRunsPanel';
import { PrescriptionPreviewPublish } from './site/PrescriptionPreviewPublish';
import { ServerConversionNotice } from './ServerConversionNotice';
import { faultText } from '@/lib/apiClient';
interface SitePublishPanelProps {
  projectId: number;
  projectName: string;
  /** Build the project and return its dist assets (path is dist-relative). */
  onBuild: () => Promise<Array<{ path: string; data: Uint8Array }>>;
}

/** Best-effort client-side slug, mirroring the server's normalizeSubdomain rules. */
function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
}


type Phase = 'idle' | 'building' | 'uploading' | 'done' | 'error';

export function SitePublishPanel({ projectId, projectName, onBuild }: SitePublishPanelProps) {
  const t = useTranslations('ide');
  const [site, setSite] = useState<SiteInfo | null>(null);
  const [subdomain, setSubdomain] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  // The fix-preview publish below builds with the same `onBuild`; the two never run at once.
  const [previewBusy, setPreviewBusy] = useState(false);
  // Whether the static-r2 target this panel publishes to is usable; null until known.
  const [staticTarget, setStaticTarget] = useState<DeployTargetAvailability | null>(null);
  const [targetsError, setTargetsError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getDeployTargets(projectId)
      .then((targets) => {
        if (cancelled) return;
        setTargetsError('');
        setStaticTarget(targets.find((x) => x.id === 'static-r2') ?? null);
      })
      .catch((e) => { if (!cancelled) setTargetsError(faultText(e, t('deployTargets.loadFailed'))); });
    return () => { cancelled = true; };
  }, [projectId, t]);

  useEffect(() => {
    let cancelled = false;
    fetchSite(projectId)
      .then((s) => {
        if (cancelled) return;
        setSite(s);
        setSubdomain(s?.subdomain ?? slugify(projectName) ?? `app-${projectId}`);
      })
      .catch(() => { if (!cancelled) setSubdomain(slugify(projectName) ?? `app-${projectId}`); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [projectId, projectName]);

  const handlePublish = useCallback(async () => {
    const slug = slugify(subdomain);
    if (!slug) { setError(t('publish.invalidSubdomain')); return; }
    setError('');
    setPhase('building');
    try {
      const assets = await onBuild();
      setPhase('uploading');
      const result = await publishSite(projectId, assets, slug);
      setSite({
        subdomain: result.subdomain,
        mode: 'static',
        status: 'active',
        versionToken: result.versionToken,
        assetCount: result.assetCount,
        totalBytes: result.totalBytes,
        publishedAt: new Date().toISOString(),
        url: result.url,
        pathUrl: result.pathUrl,
      });
      setPhase('done');
    } catch (e) {
      setError(faultText(e, t('publish.failed')));
      setPhase('error');
    }
  }, [subdomain, onBuild, projectId, t]);

  const publishing = phase === 'building' || phase === 'uploading';
  const busy = publishing || previewBusy;
  const staticDecline = staticTarget && !staticTarget.available ? staticTarget.reason : null;
  // Mirrors HOSTING_APEX (api/src/application/ide/siteHosting.ts) — display only;
  // the live URLs come from the server (site.url / pathUrl).
  const apex = 'builderforce.ai';

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, color: 'var(--text-primary)', fontSize: 14 }}>
      <div>
        <div style={{ fontWeight: 600, fontSize: 15 }}><Icon source="🚀" size="1em" /> {t('publish.title')}</div>
        <div style={{ color: 'var(--text-muted)', fontSize: 12.5, marginTop: 2 }}>
          {t('publish.description')}
        </div>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t('publish.subdomain')}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            value={subdomain}
            onChange={(e) => setSubdomain(e.target.value)}
            disabled={busy || !loaded}
            placeholder="my-app"
            spellCheck={false}
            style={{
              flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--bf-border)', background: 'var(--surface-interactive)',
              color: 'var(--text-primary)', fontSize: 14, fontFamily: 'var(--font-mono, monospace)',
            }}
          />
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>.{apex}</span>
        </div>
      </label>

      <ServerConversionNotice projectId={projectId} onPublish={handlePublish} disabled={busy || !loaded || staticDecline !== null} />
      <button
        type="button"
        onClick={handlePublish}
        disabled={busy || !loaded || staticDecline !== null}
        style={{
          padding: '10px 14px', borderRadius: 'var(--radius-md)', border: 'none', cursor: busy ? 'wait' : 'pointer',
          background: busy ? 'var(--surface-interactive)' : 'var(--coral-bright)',
          color: 'var(--text-on-accent)', fontWeight: 600, fontSize: 14,
        }}
      >
        {phase === 'building' ? t('publish.building') : phase === 'uploading' ? t('publish.uploading') : site ? t('publish.republish') : t('publish.publish')}
      </button>

      {staticDecline && (
        <div className="ui-text-small" style={{ color: 'var(--text-muted)' }}>{t(deployDeclineKey(staticDecline))}</div>
      )}
      {targetsError && (
        <div className="ui-text-small" style={{ color: 'var(--error-text)', whiteSpace: 'pre-wrap' }}>{targetsError}</div>
      )}

      {error && (
        <div style={{ color: 'var(--error-text)', fontSize: 12.5, whiteSpace: 'pre-wrap' }}>{error}</div>
      )}

      {/* Opened for an Insights fix: a preview release beside the live one. Renders nothing otherwise. */}
      <PrescriptionPreviewPublish projectId={projectId} onBuild={onBuild} disabled={publishing} onBusyChange={setPreviewBusy} />

      {site && !publishing && (
        <div style={{ borderTop: '1px solid var(--bf-border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {phase === 'done' ? t('publish.published') : t('publish.liveSite')}
          </div>
          <a href={site.url} target="_blank" rel="noreferrer" style={{ color: 'var(--coral-bright)', fontWeight: 600, wordBreak: 'break-all' }}>
            {site.url}
          </a>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {t('publish.fileCount', { count: site.assetCount })} · {formatBytes(site.totalBytes)}
            {' · '}
            {/* Path form works today, before the wildcard DNS/route is wired. */}
            <a href={site.pathUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}>
              {t('publish.preview')}
            </a>
          </div>
        </div>
      )}

      {/* The CI half: same site, built by GitHub instead of the browser. */}
      <GitHubDeployPanel projectId={projectId} subdomain={site?.subdomain ?? undefined} />

      {/* Everything that happens AFTER the deploy. Each panel gates itself on
          there being a published site, so no condition is duplicated here. */}
      {/* Going BACK, and going NATIVE. Both need the same build this panel already
          knows how to produce, so they take the same `onBuild`. */}
      <SiteReleasePanel projectId={projectId} onBuild={onBuild} />
      {/* The CI runs behind those releases, and Worker rollback. Gates itself too. */}
      <DeployRunsPanel projectId={projectId} />
      <SiteDomainPanel projectId={projectId} />
      <SiteTrafficPanel projectId={projectId} />
      {/* What the app IS — its address, its data and its people — for a project
          that came from a board. Renders nothing for a project that is not an app. */}
      <ProjectAppPanel projectId={projectId} />
    </div>
  );
}
