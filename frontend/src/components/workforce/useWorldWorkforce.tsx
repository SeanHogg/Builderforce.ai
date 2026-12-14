import { useCallback, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  adoptWorkforceControlStyles, createWorldStore, mountWorkforceControls,
  type AskDecision, type WorldStore, type WorldLabels,
} from '@builderforce/agent-world';
import type { LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';
import { subscribeWorkforces, workforceFor } from '@/lib/workforce/tabWorkforces';
import { roomLaunchRun, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';
import { subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { WorkforceLaunch } from './WorkforceLaunch';
import { WorkforceEvents } from './WorkforceEvents';

const getEmpty = () => undefined;

function workforceStream(launched?: LaunchedWorkforce) {
  let snapshot: { store: WorldStore; world: ReturnType<WorldStore['get']> } | undefined;
  return {
    get: () => snapshot,
    subscribe(notify: () => void) {
      if (!launched) return () => undefined;
      const store = createWorldStore(launched.workforce.events, launched.org, launched.workforce.scope);
      snapshot = { store, world: store.get() };
      const off = store.subscribe(world => {
        snapshot = { store, world };
        notify();
      });
      return () => { off(); store.close(); snapshot = undefined; };
    },
  };
}

/** The listener owns the stream for this launch, including its history on first subscribe. */
export function useWorldWorkforce(projectKey?: string, sessionId?: string, focusedAgent?: string, canRun = true) {
  const room = sessionId ? projectKey ?? null : null;
  const launched = useSyncExternalStore(subscribeWorkforces, () => sessionId ? roomWorkforceFor(room) : projectKey ? workforceFor(projectKey) : undefined, getEmpty);
  const run = useSyncExternalStore(subscribeActiveRuns, () => sessionId && !launched ? roomLaunchRun(room) : undefined, getEmpty);
  const t = useTranslations('roomAgents');
  const stream = useMemo(() => workforceStream(launched), [launched]);
  const snapshot = useSyncExternalStore(stream.subscribe, stream.get, getEmpty);
  const store = snapshot?.store;
  const onAnswer = useCallback(async ({ askId, approved }: AskDecision) => {
    if (canRun && launched && store?.get().asks.some(ask => ask.id === askId)) {
      await launched.workforce.resolveApproval(askId, approved);
    }
  }, [store, launched, canRun]);
  const controls = !canRun ? undefined : store && launched ? <>
    <WorkforceControls launched={launched} store={store} agentId={focusedAgent} />
    <WorkforceEvents launched={launched} agentId={focusedAgent} />
  </> : run ? <WorkforceLaunch projectId={run.projectId} /> : focusedAgent ? <p>{t('workforceNoRun')}</p> : undefined;
  return { world: snapshot?.world, onAnswer, controls };
}

function WorkforceControls({ launched, store, agentId }: { launched: LaunchedWorkforce; store: WorldStore; agentId?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const t = useTranslations();
  const locale = useLocale();
  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    adoptWorkforceControlStyles(parent.ownerDocument);
    const { grants, workforce } = launched;
    const controls = mountWorkforceControls(parent, {
      store, locale, labels: t.raw('agentWorld') as WorldLabels,
      grantReview: grants,
      actions: {
        assign: (id, task) => workforce.assign(id, task, 'person'),
        kickoff: () => void workforce.kickoff(),
      },
    });
    if (agentId) controls.select(agentId);
    return () => controls.destroy();
  }, [launched, locale, store, agentId, t]);
  return <div ref={host} />;
}
