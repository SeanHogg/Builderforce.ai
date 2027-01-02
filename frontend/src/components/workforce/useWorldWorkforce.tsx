import { useCallback, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  adoptWorkforceControlStyles, createWorldStore, mountWorkforceControls,
  type AskDecision, type WorldStore, type WorldLabels,
} from '@builderforce/agent-world';
import { takesNoAssignments } from '@/lib/canvas/awaitingServer';
import { cardWorkforceFor, subscribeCardWorkforces } from '@/lib/workforce/cardWorkforce';
import type { LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';
import { roomLaunchRun, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';
import { subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { useRuntimeElsewhere } from '@/lib/workspace/runtimeElsewhere';
import { useCanvasBoardBridge } from '@/components/creation-canvas/canvasBoardBridge';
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

/**
 * The listener owns the stream for this launch, including its history on first subscribe. `siteId`: the card of the app the
 * world is about; another card of the same project has a workforce and a run of its own, which are never this one's.
 */
export function useWorldWorkforce(projectKey?: string, sessionId?: string, focusedAgent?: string, canRun = true, siteId?: string) {
  const room = sessionId ? projectKey ?? null : null;
  const launched = useSyncExternalStore(subscribeCardWorkforces, () => sessionId ? roomWorkforceFor(room, siteId) : projectKey ? cardWorkforceFor(projectKey, siteId) : undefined, getEmpty);
  const run = useSyncExternalStore(subscribeActiveRuns, () => sessionId && !launched ? roomLaunchRun(room, siteId) : undefined, getEmpty);
  const elsewhere = useRuntimeElsewhere(projectKey && siteId ? { projectId: projectKey, siteId } : null);
  const t = useTranslations('roomAgents');
  const board = useCanvasBoardBridge();
  const nothingToSaveIn = board?.persistence === 'local' || takesNoAssignments(board?.awaitingServer);
  const stream = useMemo(() => workforceStream(launched), [launched]);
  const snapshot = useSyncExternalStore(stream.subscribe, stream.get, getEmpty);
  const store = snapshot?.store;
  const onAnswer = useCallback(async ({ askId, approved }: AskDecision) => {
    if (canRun && launched && store?.get().asks.some(ask => ask.id === askId)) {
      await launched.workforce.resolveApproval(askId, approved);
    }
  }, [store, launched, canRun]);
  const controlsNow = () => {
    if (!canRun) return undefined;
    if (store && launched) {
      return <>
        <WorkforceControls launched={launched} store={store} agentId={focusedAgent} oneOffTasks={!sessionId || nothingToSaveIn} />
        <WorkforceEvents launched={launched} agentId={focusedAgent} />
      </>;
    }
    if (run) return <WorkforceLaunch projectId={run.projectId} siteId={siteId} />;
    return focusedAgent ? <p>{t(elsewhere ? 'workforceElsewhere' : 'workforceNoRun')}</p> : undefined;
  };
  return { world: snapshot?.world, onAnswer, controls: controlsNow() };
}

interface WorkforceControlsProps {
  launched: LaunchedWorkforce;
  store: WorldStore;
  agentId?: string;
  /**
   * Offer a box to give an agent one task. Not in a saved session, where what an agent does is saved (`SessionAgentPanel`).
   * A draft session, and one the workspace does not take, has nowhere to save it, so there one task at a time is the only way to give an agent work.
   */
  oneOffTasks: boolean;
}

function WorkforceControls({ launched, store, agentId, oneOffTasks }: WorkforceControlsProps) {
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
        // In a saved session what each agent does is saved there, so no unsaved task is offered beside it.
        ...(oneOffTasks ? { assign: (id: string, task: string) => workforce.assign(id, task, 'person') } : {}),
        kickoff: () => void workforce.kickoff(),
      },
    });
    if (agentId) controls.select(agentId);
    return () => controls.destroy();
  }, [launched, locale, store, agentId, oneOffTasks, t]);
  return <div ref={host} />;
}
