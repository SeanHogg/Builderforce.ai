import React from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminSecurityDetails } from '@/lib/adminApi';
import { downloadText } from '@/lib/download';
import { Select } from '@/components/Select';
import { SecurityCard } from './SecurityCard';
import type { SecurityRun, SecurityTarget } from './securityAction';
import type { MfaForm, MfaMode } from './useMfaForm';

/** Credential entry for the active mode (six-digit TOTP or a recovery code). */
function MfaCredentialInput({ form }: { form: MfaForm }) {
  const t = useTranslations('admin');
  return (
    <input
      type="text"
      placeholder={form.mode === 'totp' ? t('security.sixDigitCode') : t('security.recoveryCode')}
      value={form.activeValue}
      onChange={(e) => form.setActiveValue(e.target.value)}
      className="admin-select"
      style={{ width: 160 }}
    />
  );
}

/**
 * MFA card for the selected user: set up (QR + manual key), enable with a code,
 * or — once enabled — disable / regenerate recovery codes and download them.
 * `setMessage` writes the panel banner (the "Scan QR…" instruction lands there).
 */
export function MfaSection({
  mfa,
  userEmail,
  target,
  run,
  setMessage,
  form,
}: {
  mfa: AdminSecurityDetails['mfa'];
  userEmail: string;
  target: SecurityTarget;
  run: SecurityRun;
  setMessage: (message: string) => void;
  form: MfaForm;
}) {
  const t = useTranslations('admin');
  const { tenantId, userId } = target;

  return (
    <SecurityCard title={t('security.mfaHeading')}>
      {!mfa.enabled && !mfa.setupPending && (
        <button
          type="button"
          className="admin-tab"
          onClick={() => run(async () => {
            const r = await adminApi.securityMfaSetup(tenantId, userId);
            form.setManualKey(r.manualEntryKey ?? '');
            window.open(r.otpauthUrl);
            setMessage(t('security.scanQrInstruction'));
          })}
        >
          {t('security.setUpMfa')}
        </button>
      )}
      {!mfa.enabled && mfa.setupPending && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {form.manualKey && (
            <div style={{ fontSize: 12 }}>
              <span className="text-muted">{t('security.manualEntryKey')} </span>
              <code style={{ background: 'var(--bg-elevated)', padding: '2px 6px', borderRadius: 'var(--radius-sm)' }}>{form.manualKey}</code>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder={t('security.sixDigitCode')}
              value={form.code}
              onChange={(e) => form.setCode(e.target.value)}
              className="admin-select"
              style={{ width: 120 }}
            />
            <button
              type="button"
              className="admin-tab active"
              disabled={form.code.length !== 6}
              onClick={() => run(async () => {
                const r = await adminApi.securityMfaEnable(tenantId, userId, form.code);
                form.setRecoveryCodes(r.recoveryCodes ?? []);
                form.setCode('');
                form.setManualKey('');
              })}
            >
              {t('security.enableMfa')}
            </button>
          </div>
        </div>
      )}
      {mfa.enabled && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="text-muted" style={{ fontSize: 12 }}>{t('security.disableWith')}</label>
            <Select
              className="admin-select"
              value={form.mode}
              onChange={(e) => form.setMode(e.target.value as MfaMode)}
              style={{ width: 100 }}
            >
              <option value="totp">{t('security.totpCode')}</option>
              <option value="recovery">{t('security.recoveryCode')}</option>
            </Select>
            <MfaCredentialInput form={form} />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => run(async () => {
                await adminApi.securityMfaDisable(tenantId, userId, form.credential());
                form.setCode('');
                form.setRecoveryCode('');
              })}
            >
              {t('security.disableMfa')}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="text-muted" style={{ fontSize: 12 }}>{t('security.regenerateRecoveryCodes')}</span>
            <MfaCredentialInput form={form} />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => run(async () => {
                const r = await adminApi.securityRegenerateRecoveryCodes(tenantId, userId, form.credential());
                form.setRecoveryCodes(r.recoveryCodes ?? []);
              })}
            >
              {t('security.regenerate')}
            </button>
          </div>
          {form.recoveryCodes.length > 0 && (
            <div style={{ fontSize: 12 }}>
              <div className="health-label">{t('security.recoveryCodesSave')}</div>
              <pre style={{ background: 'var(--bg-elevated)', padding: 12, borderRadius: 'var(--radius-md)', overflow: 'auto' }}>{form.recoveryCodes.join('\n')}</pre>
              <button
                type="button"
                className="btn-ghost"
                style={{ marginTop: 4 }}
                onClick={() => {
                  downloadText(
                    form.recoveryCodes.join('\n'),
                    `recovery-codes-${userEmail}-${new Date().toISOString().slice(0, 10)}.txt`,
                  );
                }}
              >
                {t('security.downloadRecoveryCodes')}
              </button>
            </div>
          )}
        </div>
      )}
    </SecurityCard>
  );
}
