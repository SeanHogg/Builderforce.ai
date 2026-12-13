import { useTranslations } from 'next-intl';
import { getLanguage } from '@/lib/utils';
import { runtimeApi, type TaskFileContent } from '@/lib/builderforceApi';
import { useEffect, useState } from 'react';
import { MonacoDiff } from '@builderforce/code-editor';
import { ChunkErrorBoundary } from '@/components/ChunkErrorBoundary';
import { loadMonacoReact } from '@/lib/monaco/bundledMonaco';
import { faultMessage } from '@/lib/apiClient';
/**
 * Read-only viewer for one changed file in the Changes tab: fetches its current (ticket branch) + base (fork point)
 * contents and renders them in the ONE code editor's Monaco diff (`@builderforce/code-editor`), side by side when both
 * exist, else the single side. It is the editor the in-browser IDE uses, so reviewing a change here reads like the editor.
 */

interface FileChangeViewerProps {
  taskId: number;
  path: string;
  height?: number;
}

export function FileChangeViewer({ taskId, path, height = 420 }: FileChangeViewerProps) {
  const t = useTranslations('fileChangeViewer');
  const [data, setData] = useState<TaskFileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    runtimeApi.taskFileContent(taskId, path)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e: unknown) => { if (!cancelled) setError(faultMessage(e, t('loadFailed'))); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [taskId, path, t]);

  const note: React.CSSProperties = { height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13, padding: 16, textAlign: 'center' };

  if (loading) return <div style={note}>{t('loadingFile', { path })}</div>;
  if (error) return <div style={note}>{error}</div>;
  if (!data) return <div style={note}>{t('noContent')}</div>;
  if (!data.bound) {
    return (
      <div style={note}>
        {t('cannotShow', { reason: data.reason ?? t('noRepoBound') })}
      </div>
    );
  }
  if (data.current == null && data.base == null) {
    return <div style={note}>{t('noContentOnBranch', { path })}</div>;
  }

  return (
    <ChunkErrorBoundary compact>
      <div style={{ height, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
        <MonacoDiff
          language={getLanguage(path)}
          before={data.base}
          after={data.current}
          load={loadMonacoReact}
          loading={<div style={{ ...note, height: '100%' }}>{t('loadingEditor')}</div>}
        />
      </div>
      {(data.currentTruncated || data.baseTruncated) && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
          {t('truncated')}
        </div>
      )}
    </ChunkErrorBoundary>
  );
}
