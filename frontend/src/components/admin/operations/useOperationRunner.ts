/**
 * Client-sequenced operation runs.
 *
 * "Run group" and "Run due now" are NOT one server call: the page posts one `/run`
 * per operation, in `after` order. That gives a progress line per operation, keeps
 * a failure isolated to its own row, and lets a dependant be skipped when its
 * predecessor failed and it declared `skipIfAfterFailed`.
 *
 * Anything that `dispatches` (starts billable agent runs) is confirmed ONCE for the
 * whole run through the existing `useConfirm`, before the first request.
 */
import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';
import { errText } from '../adminShared';
import { operationsApi, type OperationRunResult, type OperationView } from './operationsClient';

export type RunStatus = 'pending' | 'running' | 'ok' | 'failed' | 'skipped';

export interface RunProgress {
  status: RunStatus;
  /** Operation summary, error text, or the skip reason. */
  detail: string | null;
}

/**
 * Order `ops` so each runs after its `after` predecessor. A predecessor outside the
 * set (another group) imposes no order and never causes a skip. Stable for ops
 * with no relation; a cycle (a registry bug) falls back to registry order.
 */
export function orderForRun(ops: readonly OperationView[]): OperationView[] {
  const inSet = new Map(ops.map((op) => [op.key, op]));
  const placed = new Set<string>();
  const out: OperationView[] = [];
  const visiting = new Set<string>();
  const place = (op: OperationView) => {
    if (placed.has(op.key) || visiting.has(op.key)) return;
    visiting.add(op.key);
    const pred = op.after ? inSet.get(op.after) : undefined;
    if (pred) place(pred);
    visiting.delete(op.key);
    placed.add(op.key);
    out.push(op);
  };
  ops.forEach(place);
  return out;
}

interface RunnerOptions {
  /** Called once a run finishes so the page can re-read the overview. */
  onSettled?: () => void;
}

export function useOperationRunner({ onSettled }: RunnerOptions = {}) {
  const t = useTranslations('admin.operations');
  const confirm = useConfirm();
  const [progress, setProgress] = useState<Record<string, RunProgress>>({});
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const mark = useCallback((key: string, next: RunProgress) => {
    setProgress((prev) => ({ ...prev, [key]: next }));
  }, []);

  /**
   * Run `ops` (already the operations the operator asked for) in dependency order.
   * Resolves once every one has settled; never rejects — a failure is a row state.
   */
  const run = useCallback(async (ops: readonly OperationView[], label: string, trigger: 'manual' | 'group'): Promise<void> => {
    if (runningRef.current || ops.length === 0) return;
    const dispatching = ops.filter((op) => op.dispatches && op.enabled && op.available);
    const confirmed = dispatching.length > 0;
    if (confirmed) {
      const ok = await confirm({
        title: t('confirm.title'),
        message: t('confirm.dispatch', { target: label, count: dispatching.length }),
        confirmLabel: t('confirm.confirmLabel'),
      });
      if (!ok) return;
    }

    runningRef.current = true;
    setRunning(true);
    const ordered = orderForRun(ops);
    setProgress((prev) => {
      const next = { ...prev };
      for (const op of ordered) next[op.key] = { status: 'pending', detail: null };
      return next;
    });

    const failed = new Set<string>();
    try {
      for (const op of ordered) {
        if (!op.enabled || !op.available) {
          mark(op.key, { status: 'skipped', detail: t(op.available ? 'skipped.disabled' : 'skipped.unavailable') });
          continue;
        }
        if (op.after && op.skipIfAfterFailed && failed.has(op.after)) {
          failed.add(op.key);
          mark(op.key, { status: 'skipped', detail: t('skipped.afterFailed', { after: op.after }) });
          continue;
        }
        mark(op.key, { status: 'running', detail: null });
        try {
          const result: OperationRunResult = await operationsApi.run(op.key, {
            trigger,
            ...(op.dispatches ? { confirm: true } : {}),
          });
          if (result.skipped) {
            if (result.skipped === 'after_failed') failed.add(op.key);
            mark(op.key, { status: 'skipped', detail: t(`skipped.${result.skipped === 'after_failed' ? 'afterFailed' : result.skipped}`, { after: op.after ?? '' }) });
          } else if (result.ok) {
            mark(op.key, { status: 'ok', detail: result.summary });
          } else {
            failed.add(op.key);
            mark(op.key, { status: 'failed', detail: result.summary });
          }
        } catch (cause) {
          // Isolated: the error is shown on this row and the run carries on.
          failed.add(op.key);
          mark(op.key, { status: 'failed', detail: errText(cause) });
        }
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      onSettled?.();
    }
  }, [confirm, mark, onSettled, t]);

  /** Run one row. */
  const runOne = useCallback((op: OperationView) => run([op], op.key, 'manual'), [run]);
  /** Run a whole list (a group card, or the `due` group). */
  const runMany = useCallback((ops: readonly OperationView[], label: string) => run(ops, label, 'group'), [run]);

  return { progress, running, runOne, runMany };
}
