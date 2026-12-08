import React from 'react';
import { useTranslations } from 'next-intl';
import type { AdminSecurityDetails } from '@/lib/adminApi';

/** Four-up summary of the selected user: email, MFA state, active sessions and tokens. */
export function SecuritySummaryCards({ details }: { details: AdminSecurityDetails }) {
  const t = useTranslations('admin');
  return (
    <div className="health-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))' }}>
      <div className="health-card" style={{ padding: 12 }}>
        <div className="health-label">{t('security.cardUser')}</div>
        <div style={{ fontSize: 14 }}>{details.user.email}</div>
      </div>
      <div className="health-card" style={{ padding: 12 }}>
        <div className="health-label">{t('security.cardMfa')}</div>
        <div style={{ fontSize: 14 }}>{details.mfa.enabled ? t('security.enabled') : t('security.off')}</div>
      </div>
      <div className="health-card" style={{ padding: 12 }}>
        <div className="health-label">{t('security.cardActiveSessions')}</div>
        <div className="health-value">{details.sessions.length}</div>
      </div>
      <div className="health-card" style={{ padding: 12 }}>
        <div className="health-label">{t('security.cardActiveTokens')}</div>
        <div className="health-value">{details.tokens.length}</div>
      </div>
    </div>
  );
}
