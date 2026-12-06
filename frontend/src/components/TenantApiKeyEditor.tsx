import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AllowedOriginsField } from '@/components/AllowedOriginsField';
import { ApiKeyRouterFields } from '@/components/ApiKeyRouterFields';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import type { TenantApiKeyRouterSettings } from '@/lib/builderforceApi';
import { routerInputErrors, routerInputsFrom, routerPatch, type RouterInputs } from '@/lib/apiKeyRouterSettings';
/**
 * Inline editor for an existing tenant API key. Shared between the owner
 * self-service flow (`/settings/api-keys`) and the superadmin mint-on-behalf
 * tab so the edit UX never drifts between the two.
 *
 * The component manages its own open/closed state — parents render an Edit
 * button that toggles it and provide a single `onSave` callback that hits
 * whichever PATCH endpoint applies (owner vs admin). Self-rendering, no
 * prop-drilled `canX` flags.
 */

const cardStyle: React.CSSProperties = {
  marginTop: 10,
  padding: 14,
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border-subtle)',
};

type KeyPatch = { name?: string; allowedOrigins?: string[] | null } & TenantApiKeyRouterSettings;

interface Props {
  initialName: string;
  initialAllowedOrigins: string[] | null;
  /** Router settings (baseline, monthly budget, rpm). Omit to hide those fields (e.g. the superadmin tab). */
  initialRouter?: TenantApiKeyRouterSettings;
  /** Called with the patch the parent should send. Resolves with the updated values to display. */
  onSave: (patch: KeyPatch) => Promise<void>;
  onCancel: () => void;
  saving?: boolean;
}

export function TenantApiKeyEditor({ initialName, initialAllowedOrigins, initialRouter, onSave, onCancel, saving }: Props) {
  const t = useTranslations('apiKeys');
  const errorMessage = useErrorMessage();
  const [name, setName] = useState(initialName);
  const [allowedOrigins, setAllowedOrigins] = useState<string[] | null>(initialAllowedOrigins);
  const initialRouterInputs = routerInputsFrom(initialRouter);
  const [router, setRouter] = useState<RouterInputs>(initialRouterInputs);
  const [error, setError] = useState<string | null>(null);
  const routerErrors = routerInputErrors(router);

  // Decide what to send: only fields the user actually changed. Avoids
  // overwriting one column when the user just wanted to edit another.
  const buildPatch = (): KeyPatch => {
    const patch: KeyPatch = {};
    if (name.trim() !== initialName) patch.name = name.trim();
    if (!sameAllowlist(allowedOrigins, initialAllowedOrigins)) patch.allowedOrigins = allowedOrigins;
    if (initialRouter) Object.assign(patch, routerPatch(initialRouterInputs, router));
    return patch;
  };

  const handleSave = async () => {
    const patch = buildPatch();
    if (Object.keys(patch).length === 0) {
      onCancel();
      return;
    }
    setError(null);
    try {
      await onSave(patch);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div style={cardStyle}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
        Name
      </div>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={saving}
        style={{
          width: '100%', padding: '8px 12px', fontSize: 13, marginBottom: 14,
          background: 'var(--bg-base)', color: 'var(--text-primary)',
          border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)',
          boxSizing: 'border-box',
        }}
      />

      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
        Browser access
      </div>
      <AllowedOriginsField
        value={allowedOrigins}
        onChange={setAllowedOrigins}
        disabled={saving}
      />

      {initialRouter && (
        <>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', margin: '14px 0 6px' }}>
            {t('routerSection')}
          </div>
          <ApiKeyRouterFields value={router} onChange={setRouter} disabled={saving} />
        </>
      )}

      {error && (
        <div style={{ fontSize: 12, color: 'var(--coral-bright)', marginTop: 8 }}>{error}</div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || name.trim().length === 0 || routerErrors.budget || routerErrors.rpm}
          style={{
            padding: '6px 12px', fontSize: 12, fontWeight: 600,
            background: 'var(--surface-interactive)', color: 'var(--text-primary)',
            border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', cursor: 'pointer',
            opacity: saving || name.trim().length === 0 || routerErrors.budget || routerErrors.rpm ? 0.5 : 1,
          }}
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          style={{
            padding: '6px 12px', fontSize: 12, fontWeight: 600,
            background: 'none', color: 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', cursor: 'pointer',
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Set-equality on the allowlist so a reorder doesn't trigger a no-op save. */
function sameAllowlist(a: string[] | null, b: string[] | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}
