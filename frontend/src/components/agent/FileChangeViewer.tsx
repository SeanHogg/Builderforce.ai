import { useTranslations } from 'next-intl';
import { getLanguage } from '@/lib/utils';
import { runtimeApi, type TaskFileContent } from '@/lib/builderforceApi';
import { useEffect, useState } from 'react';
import { CodeSurface } from '@builderforce/code-editor';
import { loadMonaco, useCodeSurfaceLabels } from '@/lib/monaco/useCodeSurface';
import { faultMessage } from '@/lib/apiClient';
/**
 * Read-only viewer for one changed file in the Changes tab.
 *
 * Fetches the file's current (ticket branch) + base (fork point) contents and
 * renders them in the ONE code surface's diff mode (`@builderforce/code-editor`):
 * modified files show a side-by-side diff, created/deleted files render the
 * single side that exists. It is the same surface the in-browser IDE and the
 * knowledge view use, so reviewing an agent's change here reads identically to
 * reviewing it in the editor.
 */

interface FileChangeViewerProps {
  taskId: number;
  path: string;
  height?: number;
}

export function FileChangeViewer({ taskId, path, height = 420 }: FileChangeViewerProps) {
  const t = useTranslations('fileChangeViewer');
  const labels = useCodeSurfaceLabels();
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
    <>
      <div style={{ height, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
        <CodeSurface
          mode="diff"
          path={path}
          language={getLanguage(path)}
          before={data.base}
          after={data.current}
          loadMonaco={loadMonaco}
          labels={labels}
        />
      </div>
      {(data.currentTruncated || data.baseTruncated) && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
          {t('truncated')}
        </div>
      )}
    </>
  );
}
