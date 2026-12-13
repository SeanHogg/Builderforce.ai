import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { Select } from '@/components/Select';
import { promptLibraryApi, type PromptVersion } from '@/lib/builderforceApi';
import { CodeSurface, diffLines, diffStat, type DiffRow } from '@builderforce/code-editor';
import { useFormat } from "@/i18n/useFormat";
import { useErrorMessage } from '@/i18n/useErrorMessage';
/**
 * PromptVersionDiff — version history + line diff for a prompt, in the canonical
 * SlideOutPanel. Lists every version and shows a unified OR side-by-side line
 * diff between any two chosen versions (defaults to previous → current). The diff
 * is the ONE code surface's diff mode (`@builderforce/code-editor`), computed client-side.
 */


export interface PromptVersionDiffProps {
  promptId: string;
  open: boolean;
  onClose: () => void;
}

export function PromptVersionDiff({ promptId, open, onClose }: PromptVersionDiffProps) {
  const errorMessage = useErrorMessage();
  const fmt = useFormat();
  const t = useTranslations('promptHistory');
  const [versions, setVersions] = useState<PromptVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fromV, setFromV] = useState<number | null>(null);
  const [toV, setToV] = useState<number | null>(null);
  const [mode, setMode] = useState<'unified' | 'split'>('unified');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setVersions(null);
    setError(null);
    promptLibraryApi.get(promptId)
      .then((entry) => {
        if (!alive) return;
        const vs = [...(entry.versions ?? [])].sort((a, b) => a.version - b.version);
        setVersions(vs);
        const last = vs[vs.length - 1]?.version ?? null;
        const prev = vs.length > 1 ? vs[vs.length - 2].version : last;
        setFromV(prev);
        setToV(last);
      })
      .catch((e: Error) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [open, promptId, errorMessage]);

  const byVersion = useMemo(() => {
    const m = new Map<number, PromptVersion>();
    for (const v of versions ?? []) m.set(v.version, v);
    return m;
  }, [versions]);

  const before = fromV == null ? '' : byVersion.get(fromV)?.body ?? '';
  const after = toV == null ? '' : byVersion.get(toV)?.body ?? '';
  const rows: DiffRow[] = useMemo(() => (fromV == null || toV == null ? [] : diffLines(before, after)), [fromV, toV, before, after]);

  const stat = useMemo(() => diffStat(rows), [rows]);

  return (
    <SlideOutPanel open={open} onClose={onClose} title={t('title')} width="wide" widthStorageKey="prompt-version-diff">
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <div style={{ color: 'var(--danger)' }}>{error}</div>}
        {!versions && !error && <div style={{ color: 'var(--text-muted)' }}>{t('loading')}</div>}

        {versions && versions.length > 0 && (
          <>
            {/* Version pickers + view mode */}
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <label style={labelCol}>
                <span style={labelText}>{t('from')}</span>
                <Select className="input" value={fromV ?? ''} onChange={(e) => setFromV(Number(e.target.value))}>
                  {versions.map((v) => <option key={v.version} value={v.version}>{t('versionN', { n: v.version })}</option>)}
                </Select>
              </label>
              <label style={labelCol}>
                <span style={labelText}>{t('to')}</span>
                <Select className="input" value={toV ?? ''} onChange={(e) => setToV(Number(e.target.value))}>
                  {versions.map((v) => <option key={v.version} value={v.version}>{t('versionN', { n: v.version })}</option>)}
                </Select>
              </label>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                <button type="button" className={`btn btn-sm ${mode === 'unified' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('unified')}>{t('unified')}</button>
                <button type="button" className={`btn btn-sm ${mode === 'split' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('split')}>{t('split')}</button>
              </div>
            </div>

            {/* Diff summary */}
            <div style={{ display: 'flex', gap: 14, fontSize: 'var(--font-size-small)' }}>
              <span style={{ color: 'var(--success)', fontWeight: 700 }}>+{stat.added} {t('added')}</span>
              <span style={{ color: 'var(--danger)', fontWeight: 700 }}>−{stat.removed} {t('removed')}</span>
              <span style={{ color: 'var(--text-muted)' }}>{t('unchanged', { n: stat.unchanged })}</span>
            </div>

            {/* Diff body */}
            <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)' }}>
              <CodeSurface mode="diff" before={before} after={after} view={mode} />
            </div>

            {/* Version notes list */}
            <div>
              <div style={{ fontSize: 'var(--font-size-small)', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>{t('allVersions')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[...versions].reverse().map((v) => (
                  <div key={v.version} style={{ display: 'flex', gap: 10, fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)', minWidth: 44 }}>{t('versionN', { n: v.version })}</span>
                    <span style={{ whiteSpace: 'nowrap' }}>{fmt.date(v.createdAt)}</span>
                    {v.notes && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.notes}</span>}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {versions && versions.length === 0 && <div style={{ color: 'var(--text-muted)' }}>{t('empty')}</div>}
      </div>
    </SlideOutPanel>
  );
}

const labelCol: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4 };
const labelText: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' };
