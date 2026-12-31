/**
 * RoleAssigneePicker — the shared "assign an existing teammate to a role" control,
 * used by BOTH the project Recommended Roster card and the Workforce → Roles tab.
 * Lets a manager pick a kind (Agent / Employee / Hire) and then a specific member
 * of the existing workforce. Self-contained: loads its own candidate lists via
 * {@link useAssignableWorkforce} and decides its own manager-only visibility.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { listMyAgents, listPurchasedAgents } from '@/lib/api';
import { membersApi } from '@/lib/auth/members';
import { listEngagements } from '@/lib/freelance/engagements';
import { kanbanApi } from '@/lib/builderforceApi';
import { useIsWorkspaceAdmin } from '@/lib/rbac';
import { useNewestRun } from '@/hooks/useNewestRun';
import { Select } from '@/components/Select';
import type { AssigneeKind } from '@/lib/kanban';

export interface AssigneeCandidate { ref: string; name: string }
export interface AssignableWorkforce {
  agents: AssigneeCandidate[];
  humans: AssigneeCandidate[];
  hires: AssigneeCandidate[];
  loading: boolean;
  reload: () => void;
}

/** Load the three assignable pools (agents, human members, active hires). Reuses the
 *  existing list endpoints so there is no new backend fan-out to keep in sync. Pass
 *  `enabled=false` to defer the fetch until the caller actually needs the lists (e.g.
 *  a roster card only needs them once a picker opens). */
export function useAssignableWorkforce(enabled = true): AssignableWorkforce {
  const { tenant, tenantToken, authReady } = useAuth();
  const isAdmin = useIsWorkspaceAdmin();
  const [agents, setAgents] = useState<AssigneeCandidate[]>([]);
  const [humans, setHumans] = useState<AssigneeCandidate[]>([]);
  const [hires, setHires] = useState<AssigneeCandidate[]>([]);
  const [loading, setLoading] = useState(true);

  // The newest load wins: an answer for the workspace or role just left must not overwrite the current one.
  const beginRun = useNewestRun();

  const load = useCallback(async () => {
    const superseded = beginRun();
    setLoading(true);
    try {
      // Prefer the ONE cached server-side union (agents incl. marketplace-hired,
      // members, active hires). Fall back to the legacy client fan-out only if the
      // endpoint is unavailable, so the picker never breaks on an older backend.
      try {
        const w = await kanbanApi.assignable();
        if (superseded()) return;
        setAgents(w.agents);
        setHumans(w.humans);
        setHires(w.hires);
        return;
      } catch { if (superseded()) return; /* else fall through to the client fan-out */ }

      const [mine, purchased] = await Promise.all([
        listMyAgents().catch(() => []),
        listPurchasedAgents().catch(() => []),
      ]);
      if (superseded()) return;
      const byId = new Map<string, AssigneeCandidate>();
      for (const a of [...mine, ...purchased]) byId.set(a.id, { ref: a.id, name: a.name });
      setAgents([...byId.values()]);

      // The member roster is a manager's read, so nobody else asks for it.
      if (isAdmin && tenant && tenantToken) {
        const members = await membersApi.list(String(tenant.id)).catch(() => []);
        if (superseded()) return;
        setHumans(members.map((m) => ({ ref: m.id, name: m.displayName ?? m.username ?? m.email })));
      } else {
        setHumans([]);
      }

      const engagements = await listEngagements().catch(() => []);
      if (superseded()) return;
      setHires(
        engagements
          .filter((e) => e.status !== 'terminated' && e.status !== 'declined')
          .map((e) => ({ ref: e.freelancerUserId, name: e.freelancerName ?? e.freelancerUserId })),
      );
    } finally {
      if (!superseded()) setLoading(false);
    }
  }, [beginRun, isAdmin, tenant, tenantToken]);

  // Fetch once per workspace and role, when enabled. `load` also changes with every token renewal, which
  // is no reason to ask again, so the scope already asked for is what decides. The stored session is
  // waited for: before it is read there is no workspace to ask about.
  const scope = `${tenant?.id ?? ''}:${tenant?.role ?? ''}`;
  const askedScope = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || authReady === false || askedScope.current === scope) return;
    askedScope.current = scope;
    void load();
  }, [authReady, enabled, scope, load]);

  return { agents, humans, hires, loading: loading && enabled, reload: () => void load() };
}

const KINDS: { id: AssigneeKind; labelKey: string }[] = [
  { id: 'agent', labelKey: 'assigneeAgent' },
  { id: 'human', labelKey: 'assigneeHuman' },
  { id: 'hire', labelKey: 'assigneeHire' },
];

export function RoleAssigneePicker({
  workforce,
  onAssign,
  onCancel,
  busy,
}: {
  workforce: AssignableWorkforce;
  onAssign: (a: { assigneeKind: AssigneeKind; assigneeRef: string; assigneeName: string }) => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const t = useTranslations('kanban');
  const [kind, setKind] = useState<AssigneeKind>('agent');
  const [ref, setRef] = useState('');

  const candidates = kind === 'agent' ? workforce.agents : kind === 'human' ? workforce.humans : workforce.hires;
  const selected = useMemo(() => candidates.find((c) => c.ref === ref), [candidates, ref]);

  // Reset the selection when the kind changes so a stale ref can't be submitted.
  useEffect(() => { setRef(''); }, [kind]);

  const seg: React.CSSProperties = {
    flex: 1, padding: '5px 8px', fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none', background: 'transparent', color: 'var(--text-secondary)',
  };
  const segActive: React.CSSProperties = { ...seg, background: 'var(--accent)', color: 'var(--text-on-accent)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--surface-2)', border: '1px solid var(--border-subtle)' }}>
      <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
        {KINDS.map((k) => (
          <button key={k.id} type="button" onClick={() => setKind(k.id)} style={kind === k.id ? segActive : seg}>
            {t(k.labelKey)}
          </button>
        ))}
      </div>
      <Select
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        disabled={workforce.loading || candidates.length === 0}
        aria-label={t('assignPick')}
        style={{ width: '100%', fontSize: 13 }}
      >
        <option value="">
          {workforce.loading ? t('assignLoading') : candidates.length === 0 ? t('assignNoneOfKind') : t('assignPick')}
        </option>
        {candidates.map((c) => (
          <option key={c.ref} value={c.ref}>{c.name}</option>
        ))}
      </Select>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onCancel} style={{ fontSize: 12, padding: '5px 10px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          {t('assignCancel')}
        </button>
        <button
          type="button"
          disabled={!selected || busy}
          onClick={() => selected && onAssign({ assigneeKind: kind, assigneeRef: selected.ref, assigneeName: selected.name })}
          style={{ fontSize: 12, padding: '5px 12px', borderRadius: 'var(--radius-sm)', cursor: selected ? 'pointer' : 'not-allowed', background: 'var(--accent)', color: 'var(--text-on-accent)', border: 'none', opacity: selected && !busy ? 1 : 0.5 }}
        >
          {busy ? t('assignSaving') : t('assignConfirm')}
        </button>
      </div>
    </div>
  );
}
