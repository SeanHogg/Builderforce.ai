'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { SESSION_RENEWED_EVENT } from '@/lib/auth';
import type { LocalWorkManagementBoot } from '@/lib/localFirst/workManagementBoot';
import { LOCAL_WORK_ROUTE } from '@/lib/localFirst/localWorkRoute';
import {
  canSyncDeviceWork,
  createDeviceTicketWithChat,
  deviceWorkNeedsRole,
  hasDeviceWorkAccount,
  readDeviceWork,
  syncDeviceWork,
} from '@/lib/localFirst/localWorkSurface';

const INITIAL_VIEW = { projects: [], tickets: [] };
const fieldClass = 'rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2';
const buttonClass = 'rounded border border-[var(--border)] px-3 py-2 disabled:opacity-50';

export function LocalWorkPage() {
  const t = useTranslations('localWork');
  const [boot, setBoot] = useState<LocalWorkManagementBoot>();
  const [view, setView] = useState<Awaited<ReturnType<typeof readDeviceWork>>>(INITIAL_VIEW);
  const [projectId, setProjectId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [title, setTitle] = useState('');
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [syncAllowed, setSyncAllowed] = useState(false);
  const [hasAccount, setHasAccount] = useState(false);
  const [needsRole, setNeedsRole] = useState(false);
  const [syncHeld, setSyncHeld] = useState(false);

  useEffect(() => {
    let disposed = false;
    let handle: LocalWorkManagementBoot | undefined;
    let unsubscribe: (() => void) | undefined;
    let reading = 0;
    const refresh = () => {
      const seq = ++reading;
      setSyncAllowed(canSyncDeviceWork());
      setHasAccount(hasDeviceWorkAccount());
      setNeedsRole(deviceWorkNeedsRole());
      if (!handle?.store || !handle.work) return;
      const { store, work, deviceId } = handle;
      void readDeviceWork({ store, work, deviceId }).then((next) => {
        if (!disposed && seq === reading) setView(next);
      }).catch(() => { if (!disposed) setFailed(true); });
    };
    void import('@/lib/localFirst/workManagementBoot').then(({ bootLocalWorkManagement }) => bootLocalWorkManagement()).then((next) => {
      if (disposed) { next.close(); return; }
      handle = next;
      setBoot(next);
      unsubscribe = next.store?.subscribe(refresh);
      refresh();
    }).catch(() => { if (!disposed) setFailed(true); });
    window.addEventListener('storage', refresh);
    // A renewal in this tab can carry a new role (`storage` only fires in the others).
    window.addEventListener(SESSION_RENEWED_EVENT, refresh);
    return () => {
      disposed = true;
      window.removeEventListener('storage', refresh);
      window.removeEventListener(SESSION_RENEWED_EVENT, refresh);
      unsubscribe?.();
      handle?.close();
    };
  }, []);

  const selected = view.projects.find((project) => project.id === projectId) ?? view.projects[0];
  const mutate = async (work: () => Promise<void>) => {
    setWorking(true);
    setFailed(false);
    try { await work(); } catch { setFailed(true); } finally { setWorking(false); }
  };
  const createProject = (event: FormEvent) => {
    event.preventDefault();
    const work = boot?.work;
    if (working || !work || !projectName.trim()) return;
    void mutate(async () => {
      const project = await work.createProject({ name: projectName });
      setProjectName('');
      setProjectId(project.id);
    });
  };
  const createTicket = (event: FormEvent) => {
    event.preventDefault();
    if (working || !boot?.store || !boot.work || !selected || !title.trim()) return;
    const { store, work, deviceId } = boot;
    void mutate(async () => {
      await createDeviceTicketWithChat({ store, work, deviceId }, selected, title.trim(), t('chatUnavailable'));
      setTitle('');
    });
  };
  const synchronize = () => {
    if (working || !boot?.store || !boot.work) return;
    const { store, work, deviceId } = boot;
    void mutate(async () => setSyncHeld(!await syncDeviceWork({ store, work, deviceId })));
  };

  return (
    <main id="main-content" className="relative mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-9">
      <header><h1 className="text-2xl font-semibold">{t('heading')}</h1></header>
      {failed && <p role="alert">{t('writeFailed')}</p>}
      {syncHeld && !needsRole && <p role="status">{t('syncHeld')}</p>}
      {!boot && !failed && <p role="status">{t('opening')}</p>}
      {boot && !boot.work && <p role="alert">{t('storageUnavailable')}</p>}
      {boot?.work && (
        <>
          <form onSubmit={createProject} className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1">{t('projectName')}
              <input data-testid="local-project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} required className={fieldClass} />
            </label>
            <button data-testid="local-project-create" type="submit" disabled={working} className={buttonClass}>{t('createProject')}</button>
          </form>
          {selected && (
            <form onSubmit={createTicket} className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1">{t('project')}
                <select value={selected.id} onChange={(event) => setProjectId(event.target.value)} className={fieldClass}>
                  {view.projects.map((project) => <option key={project.id} value={project.id}>{project.payload.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1">{t('ticketTitle')}
                <input data-testid="local-ticket-title" value={title} onChange={(event) => setTitle(event.target.value)} required className={fieldClass} />
              </label>
              <button data-testid="local-ticket-create" type="submit" disabled={working} className={buttonClass}>{t('createTicket')}</button>
            </form>
          )}
          <ul className="grid gap-2">
            {view.tickets.filter(({ ticket }) => ticket.payload.projectId === selected?.id).map(({ ticket, status }) => (
                <li key={ticket.id} data-testid="local-ticket" data-ticket-id={ticket.id} data-chat-id={ticket.payload.chatClientId}
                  data-sync-status={status} className="flex items-center justify-between gap-3 rounded border border-[var(--border)] px-3 py-2">
                  <span>{ticket.payload.title}</span><span>{t(`status.${status}`)}</span>
                </li>
            ))}
          </ul>
          {syncAllowed && <button data-testid="local-work-sync" type="button" onClick={synchronize} disabled={working}
            className={`${buttonClass} self-start`}>{t('sync')}</button>}
          {syncAllowed && needsRole && <p role="status" data-testid="local-work-needs-role" className="text-[var(--text-secondary)]">{t('syncNeedsRole')}</p>}
          {!hasAccount && <Link href={`/login?next=${encodeURIComponent(LOCAL_WORK_ROUTE)}`} prefetch={false}
            className="self-start underline">{t('signInToSync')}</Link>}
        </>
      )}
    </main>
  );
}
