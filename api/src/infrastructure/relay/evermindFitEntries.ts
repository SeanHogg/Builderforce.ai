/**
 * The fit half of a coordinator merge: turn the queued contributions of one drain into the
 * batch of weight deltas FedAvg merges.
 *
 * Delta entries (the `/learn` door — an on-prem runner already ran the fit) decode directly;
 * text entries are ADAPTED here (fresh base copy → fit → diff), the fit IDE/cloud
 * deliberately don't run on their own. Both land in the SAME batch. `evermindDrain` owns
 * the merge, the publish and the bookkeeping; this owns "what did each entry contribute".
 */
import {
  decodeDeltaPayload,
  deltaUnusableReason,
  type BPETokenizer,
  type EvermindModelPackage,
} from '@seanhogg/builderforce-memory-engine';
import { adaptPreDistilledEntry, distillEvermindEntry, type evermindStudent } from '../../application/llm/evermindDistillation';
import type { EffectiveTeacher } from '../../application/llm/evermindTeacher';
import type { NormalizedErrorEvent } from '../../application/quality/errorSpec';
import {
  RECENT_PROMPT_CHARS,
  RECENT_TEXT_CHARS,
  deferredKey,
  type CoordinatorHost,
  type DeferredContribution,
  type MergedMemory,
  type PendingEntry,
} from './evermindCoordinatorState';

/**
 * What one drain accumulates while it fits its entries. Created BEFORE the drain's `try` and
 * filled in place, so the drain's `finally` still sees the ids consumed and the teacher faults
 * raised by an entry that threw half way through the loop.
 */
export interface FitBatch {
  diffs: ArrayBuffer[];
  weights: number[];
  /** Per-entry provenance for the inspection ring, stamped with the merged version once the merge lands. */
  merged: MergedMemory[];
  /** Only the entries consumed this alarm are cleared; text entries past the fit cap stay queued. */
  processedIds: number[];
  /** Real training telemetry across the adaptations, so the Knowledge Map shows what teaching did to the weights. */
  lossSum: number;
  lossN: number;
  seqTotal: number;
  /** Teacher-distillation faults, ingested into the Quality pillar (error_groups) so a 4xx-ing teacher alerts. */
  faultEvents: NormalizedErrorEvent[];
}

export const newFitBatch = (): FitBatch => ({
  diffs: [], weights: [], merged: [], processedIds: [], lossSum: 0, lossN: 0, seqTotal: 0, faultEvents: [],
});

/** The base model one drain fits against. */
export interface FitBase {
  tenantId: number;
  projectId: number;
  basePkg: EvermindModelPackage;
  tok: BPETokenizer;
  isLM: boolean;
  student: ReturnType<typeof evermindStudent>;
  /** Resolved ONCE per alarm — the token scan is a per-tenant constant across the batch. */
  effectiveTeacher: EffectiveTeacher;
  /** Per-alarm fit cap (env-tunable) bounding the DO's CPU per alarm. */
  maxFits: number;
}

/** Fit every usable entry of one drain into `batch`. */
export async function fitEntries(host: CoordinatorHost, base: FitBase, usable: PendingEntry[], batch: FitBatch): Promise<void> {
  const { tenantId, projectId, basePkg, isLM, student, effectiveTeacher } = base;
  let textFits = 0;
  let narrationSkipped = 0;
  let teacherDeferred = 0;
  for (const e of usable) {
    if (e.diffB64) {
      batch.processedIds.push(e.id); // consumed whether or not it proves usable
      // Validated ONE AT A TIME before it joins the batch: `mergeCheckpointDiffs`
      // throws on a malformed diff, and a throw here would drop every entry this
      // alarm already consumed — text fits included. A bad push costs only itself.
      let delta: ArrayBuffer;
      try {
        delta = decodeDeltaPayload({ diff: e.diffB64 });
      } catch (error) {
        host.reportError(error, {
          operation: 'dropped undecodable delta',
          context: { tenantId, projectId, entryId: e.id },
          level: 'warning',
        });
        continue;
      }
      const unusable = deltaUnusableReason(delta, basePkg.checkpoint);
      if (unusable) {
        console.warn(`[evermind] dropped unusable delta tenant=${tenantId} project=${projectId} id=${e.id}: ${unusable}`);
        continue;
      }
      batch.diffs.push(delta);
      batch.weights.push(e.weight);
      // A pre-diffed delta has no text; its label (run/ticket provenance) takes the
      // `prompt` slot text entries use, so the console renders it without a special
      // case. `fitted` — its weights are in the batch, so it moved the neocortex.
      batch.merged.push({
        id: e.id,
        kind: 'delta',
        weight: e.weight,
        fitted: true,
        ...(e.label ? { prompt: e.label.slice(0, RECENT_PROMPT_CHARS) } : {}),
      });
    } else if (e.text && isLM) {
      if (textFits >= base.maxFits) continue; // defer — leave queued for next alarm
      batch.processedIds.push(e.id); // consumed even if it yields no trainable window
      // Teacher distillation: when a (budget-gated) frontier teacher is in effect,
      // adapt on that model's EXEMPLAR instead of the raw run text — feeding any
      // frontier LLM back into the Evermind. With the run's TASK PROMPT threaded
      // through, the teacher ANSWERS the task (task → ideal answer); otherwise it
      // refines the output. A teacher failure falls back to the raw text so the
      // contribution is never lost. The student is the SAME adaptation recipe the
      // on-prem producer runs (engine `adaptAndDiff`), so a server-side fit and a
      // pushed delta are the same size of update. [[evermind-learning-architecture]]
      // A pre-distilled entry (the deferred teacher's batch answer, posted back) skips
      // the teacher. Otherwise the teacher call is offered to the batch queue (lever
      // D6): nobody waits on it, and the handler posts the answer back as a
      // pre-distilled contribution — so a deferred entry is QUEUED, not dropped.
      const training = e.distillation
        ? await adaptPreDistilledEntry(student, e.text, e.distillation)
        : await distillEvermindEntry(
            host.env, tenantId, effectiveTeacher, student, e.text,
            { prompt: e.prompt ?? null, defer: { db: host.db, projectId, chatId: e.chatId ?? null, weight: e.weight, contributionId: e.id } },
          );
      if (training.deferredJobId != null) {
        teacherDeferred++;
        await host.state.storage.put(deferredKey(e.id), { batchJobId: training.deferredJobId } satisfies DeferredContribution);
        continue;
      }
      const adapted = training.adapted;
      if (training.narrationOnly && !adapted) {
        // All mid-turn narration ("Let me check…") — consumed, deliberately not learned.
        narrationSkipped++;
        continue;
      }
      if (!adapted) continue;
      // Record the trainer's real final-epoch mean loss so the map's training
      // readout reflects measured convergence, not a stand-in.
      const loss = adapted.loss;
      if (Number.isFinite(loss) && loss > 0) { batch.lossSum += loss; batch.lossN++; }
      batch.seqTotal += adapted.sequences;
      batch.diffs.push(adapted.diff);
      batch.weights.push(e.weight);
      textFits++;
      // Keep a readable snippet of WHAT was learned for the inspection ring. When a
      // teacher distilled this entry, the model learned from the teacher's EXEMPLAR
      // (its ideal answer), so that is what "Learned" must show — recording the raw
      // input instead makes a teach-a-task echo the question back as its own answer
      // (e.text === the task the user typed). Undistilled entries fall back to the
      // run text (narration stripped), the meaningful signal there — EXCEPT on a teach-a-task,
      // where the raw text IS the question: producing no answer is a fault to report,
      // not an echo to display, so we record the reason and omit the text entirely.
      const isEcho = !training.distilled && !!e.prompt && e.text.trim() === e.prompt.trim();
      const learnedText = training.learnedText ?? e.text;
      batch.merged.push({
        id: e.id,
        kind: 'text',
        weight: e.weight,
        // The diff for this entry went into the batch immediately above, so it
        // provably moved neocortex weights. Recorded explicitly — the Knowledge
        // Map credits the Neocortex off this flag, not off `kind`.
        fitted: true,
        ...(e.prompt ? { prompt: e.prompt.slice(0, RECENT_PROMPT_CHARS) } : {}),
        // Provenance survives the merge: without it a memory cannot be attributed
        // to the conversation that produced it, and recall cannot tier by chat.
        ...(e.chatId != null ? { chatId: e.chatId } : {}),
        ...(isEcho ? {} : { text: learnedText.slice(0, RECENT_TEXT_CHARS) }),
        distilled: training.distilled,
        ...(training.teacherModel ? { teacherModel: training.teacherModel } : {}),
        ...(training.skipReason ? { skipReason: training.skipReason } : {}),
        ...(training.skipDetail ? { skipDetail: training.skipDetail } : {}),
        ...(training.attemptedTeacherModel ? { attemptedTeacherModel: training.attemptedTeacherModel } : {}),
      });
      // A PINNED teacher that produced nothing is an operational fault (bad model
      // pin, no credit, vendor down) that otherwise fails silently — the exact way
      // "teacher mode isn't working" stayed invisible. Log it so it's greppable.
      if (training.attemptedTeacherModel) {
        console.warn(
          `[evermind] teacher distillation failed tenant=${tenantId} project=${projectId} ` +
          `model=${training.attemptedTeacherModel} reason=${training.skipReason} detail=${training.skipDetail ?? 'none'}`,
        );
        // Group ALL faults for the same (project, teacher, reason) into ONE
        // error_groups row whose count climbs — a stable fingerprint keyed on those,
        // never the per-entry id, so a repeatedly-failing teacher is one climbing
        // alert rather than a flood of singletons.
        batch.faultEvents.push({
          fingerprint: `evermind-teacher-fault:${projectId}:${training.attemptedTeacherModel}:${training.skipReason ?? 'unknown'}`,
          type: 'EvermindTeacherDistillationFault',
          message:
            `Teacher distillation failed for pinned model ${training.attemptedTeacherModel}: ` +
            `${training.skipReason ?? 'unknown'}${training.skipDetail ? ` — ${training.skipDetail}` : ''}`,
          level: 'error',
          timestamp: new Date().toISOString(),
          source: 'evermind-teacher',
          tags: {
            service: 'evermind',
            teacherModel: training.attemptedTeacherModel,
            ...(training.skipReason ? { skipReason: String(training.skipReason) } : {}),
          },
          context: { tenantId, projectId, entryId: e.id },
        });
      }
    } else {
      batch.processedIds.push(e.id); // unusable (e.g. text but base isn't an evermind-lm)
    }
  }

  if (teacherDeferred > 0) {
    console.info(`[evermind] queued ${teacherDeferred} teacher call(s) on a provider batch tenant=${tenantId} project=${projectId}`);
  }
  if (narrationSkipped > 0) {
    console.warn(`[evermind] skipped ${narrationSkipped} narration-only run text(s) tenant=${tenantId} project=${projectId}`);
  }
}
