import React from 'react';
import { useTranslations } from 'next-intl';

/** Padded card with a heading row (optional trailing action) used by each detail section. */
export function SecurityCard({
  title,
  action,
  children,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="health-card" style={{ padding: 16 }}>
      {action ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div className="health-label">{title}</div>
          {action}
        </div>
      ) : (
        <div className="health-label" style={{ marginBottom: 12 }}>{title}</div>
      )}
      {children}
    </div>
  );
}

/** Row-level "Revoke" button shared by the sessions and tokens tables. */
export function RevokeButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('admin');
  return (
    <button type="button" className="btn-ghost" onClick={onClick}>
      {t('security.revoke')}
    </button>
  );
}
