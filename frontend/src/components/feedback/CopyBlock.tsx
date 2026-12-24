import { useTranslations } from 'next-intl';
import { useCopyToClipboard } from '@/lib/useCopyToClipboard';

const pre: React.CSSProperties = {
  background: 'var(--bg-deep)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)',
  padding: 12, fontSize: 'var(--font-size-small)', color: 'var(--text-primary)', overflowX: 'auto',
  whiteSpace: 'pre-wrap', wordBreak: 'break-all',
};

export function CopyBlock({ label, value, btnSubtle }: { label: string; value: string; btnSubtle: React.CSSProperties }) {
  const t = useTranslations('feedback');
  const { copied, copy: copyValue } = useCopyToClipboard(1500);
  const copy = () => { void copyValue(value); };
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
        <span style={{ fontSize: 'var(--font-size-small)', fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</span>
        <button type="button" style={btnSubtle} onClick={copy} aria-label={t('setup.copy')}>{copied ? '✓' : '⧉'}</button>
      </div>
      <pre style={pre}>{value}</pre>
    </div>
  );
}
