/**
 * The coordinator's MERGE: drain the pending queue into ONE gated, published version.
 *
 * Shared by the debounced alarm and the on-demand `/flush` (DRY), so a "Learn now" is
 * identical to a natural merge, just immediate. What each queued entry contributes is
 * `evermindFitEntries`; this is the order of operations around it — load the base, gate the
 * FedAvg on held-out eval loss, publish the next immutable version, re-grade it, embed its
 * memories, and record what happened.
 */
import {
  EvermindModelPackage,
  BPETokenizer,
  type EvalExample,
} from '@seanhogg/builderforce-memory-engine';
import { assessLMCoherence } from '@seanhogg/builderforce-memory/evermind';
import {
  getProjectEvermindHead,
  putProjectEvermindVersion,
  recordProjectEvermindMerge,
  quarantineProjectEvermind,
  projectEvermindRef,
} from '../../application/llm/projectEvermind';
import { resolveEvermindTeacherModel, type EffectiveTeacher } from '../../application/llm/evermindTeacher';
import { evermindStudent } from '../../application/llm/evermindDistillation';
import { ingestErrorEvents } from '../../application/quality/ingestEngine';
import { embedForRecall, evermindRecallFingerprint, packVec } from '../../application/llm/evermindEmbed';
import { mergeRegressionRefusal, type DeltaRefusal } from '../../application/llm/evermindDeltaLearn';
import { gateEvermindMerge } from '../../application/llm/evermindMergeGate';
import {
  DEBOUNCE_MS,
  EVAL_KEY,
  EVAL_MAX,
  EVAL_POINTS_KEY,
  EVAL_POINTS_MAX,
  EVAL_TEXT_CHARS,
  MAX_FITS_PER_ALARM,
  META_KEY,
  PENDING_KEY,
  TRAINING_KEY,
  TRAINING_MAX,
  dropProcessed,
  pushRing,
  readPending,
  type CoordMeta,
  type CoordinatorHost,
  type EvalPoint,
  type TrainingPoint,
} from './evermindCoordinatorState';
import { fitEntries, newFitBatch } from './evermindFitEntries';
import { rememberEmbeddingModel } from './evermindRecallModel';

/**
 * What a drain did. `merged` is the number of contributions folded in; `newVersion` is the
 * version they were merged into (null when nothing merged); `refusal` is set when the
 * held-out eval gate refused the batch (nothing published, the batch consumed — re-merging
 * it would regress again).
 */
export interface DrainResult {
  merged: number;
  newVersion: number | null;
  refusal?: DeltaRefusal;
}

const NOTHING_MERGED: DrainResult = { merged: 0, newVersion: null };

export async function drainPending(host: CoordinatorHost): Promise<DrainResult> {
  const storage = host.state.storage;
  const meta = await storage.get<CoordMeta>(META_KEY);
  const pending = await readPending(storage);
  if (!meta || pending.length === 0) return NOTHING_MERGED;

  const { tenantId, projectId } = meta;
  const head = await getProjectEvermindHead(host.env, host.db, tenantId, projectId);
  if (head.version === 0 || !head.ref) {
    // Lost its base somehow — drop the queue so it can't wedge.
    await storage.delete(PENDING_KEY);
    return NOTHING_MERGED;
  }

  // Snapshot the entries we'll process by id, so a /learn that lands mid-merge
  // is preserved (re-queued) rather than silently cleared.
  const snapshot = pending.slice();
  const usable = snapshot.filter((e) => e.baseVersion === head.version);

  if (usable.length === 0) {
    // Everything queued is stale against the current head — discard and stop.
    await dropProcessed(storage, snapshot.map((e) => e.id));
    return NOTHING_MERGED;
  }

  const batch = newFitBatch();
  try {
    const store = host.env.UPLOADS;
    if (!store) return NOTHING_MERGED; // no R2 → can't merge; leave everything pending for a later alarm
    const baseObj = await store.get(`${head.ref}/model.evermind`);
    const tokObj = await store.get(`${head.ref}/tokenizer.json`);
    if (!baseObj || !tokObj) {
      await dropProcessed(storage, snapshot.map((e) => e.id));
      return NOTHING_MERGED;
    }

    const basePkg = EvermindModelPackage.fromBlob(await baseObj.arrayBuffer());
    const tokenizer = JSON.parse(await tokObj.text()) as { vocab: Record<string, number>; merges: string[] };
    const isLM = basePkg.manifest.modelType === 'evermind-lm';
    const tok = new BPETokenizer();
    if (isLM) tok.loadFromObjects(tokenizer.vocab, tokenizer.merges);

    // Per-alarm fit cap — env-tunable (EVERMIND_MAX_FITS_PER_ALARM) so the DO's
    // per-alarm CPU envelope can be lowered without a code change.
    const maxFits = Math.max(1, Math.trunc(Number(host.env.EVERMIND_MAX_FITS_PER_ALARM)) || MAX_FITS_PER_ALARM);
    // Resolve the effective (budget-gated) teacher ONCE per alarm — the token scan
    // is a per-tenant aggregate constant across this batch, so it must not run per
    // entry. null unless a teacher is pinned AND there's trainable text to distil.
    const effectiveTeacher: EffectiveTeacher = (isLM && usable.some((e) => !!e.text && !e.distillation))
      ? await resolveEvermindTeacherModel(host.env, host.db, tenantId, head.teacherModel)
      : { model: null, reason: 'not_pinned' };
    await fitEntries(host, { tenantId, projectId, basePkg, tok, isLM, student: evermindStudent(basePkg, tok), effectiveTeacher, maxFits }, usable, batch);
    const { diffs, weights, merged: mergedMeta } = batch;
    if (diffs.length === 0) return NOTHING_MERGED; // nothing merged (finally drops what we consumed)

    // FedAvg, gated: score the PREVIOUS vs the MERGED model on the held-out set of
    // examples taught BEFORE this merge (so this batch never grades its own fit). A merge
    // that raises the loss is refused — nothing is published and the batch is consumed;
    // an unscorable one (no held-out set yet, not an LM) merges as it always did.
    const evalSet = isLM ? ((await storage.get<EvalExample[]>(EVAL_KEY)) ?? []) : [];
    const { merge, mergedLM } = gateEvermindMerge(basePkg, tok, evalSet, diffs, weights, isLM);
    if (merge.refusedReason === 'regressed') {
      host.reportError(new Error('evermind merge refused: held-out eval loss regressed'), {
        operation: 'merge gate',
        context: { tenantId, projectId, baseLoss: merge.baseLoss, newLoss: merge.newLoss, contributions: mergedMeta.length },
        level: 'warning',
      });
      return { merged: 0, newVersion: null, refusal: mergeRegressionRefusal(merge) };
    }
    const { checkpoint, contributors, mergedRows, deltaNorm } = merge;

    // Repackage the merged weights as the next immutable version (recomputes the
    // manifest checksum), carrying the base name + model card forward. The gate's
    // scorer already loaded them when it scored the merge.
    const lm = mergedLM ?? basePkg.loadLM();
    if (!mergedLM) lm.loadWeights(checkpoint);
    const nextVersion = head.version + 1;
    const nextPkg = EvermindModelPackage.fromLM(lm, {
      name: basePkg.manifest.name,
      version: String(nextVersion),
      card: basePkg.manifest.card,
    });

    await putProjectEvermindVersion(store, tenantId, projectId, nextVersion, nextPkg.toBlob(), tokenizer);
    await recordProjectEvermindMerge(host.env, host.db, tenantId, projectId, nextVersion, contributors);

    // Use the persisted artifact identity for newly generated embeddings.
    const nextRef = projectEvermindRef(tenantId, projectId, nextVersion);

    // ── Post-merge fitness re-benchmark ────────────────────────────────────
    // Promotion to `inferenceEnabled` is benchmark-gated, but EVERY merge changes the
    // weights — so a head that passed the probe at version N can degrade into
    // gibberish by version N+k with nothing re-checking it, and the serve path picks
    // up the new ref immediately. That is how a head ended up answering users in
    // invented words. Re-grade the JUST-MERGED model here (the coordinator alarm, off
    // the request path, with the model already in memory — no R2 reload) using the
    // same probe + the same `looksLikeCoherentText` bar the enable gate uses, and
    // quarantine it through the same shared writer if it is no longer fit to serve.
    // Only for a head that is actually serving; best-effort, never fails the merge.
    if (isLM && head.inferenceEnabled) {
      try {
        const fitness = assessLMCoherence(lm, tok);
        if (!fitness.ready) {
          await quarantineProjectEvermind(
            host.env, host.db, tenantId, projectId,
            `Auto-quarantined at v${nextVersion}: the merged model failed the coherence probe `
            + `(${Math.round(fitness.passRate * 100)}% of samples readable). Learning continues; `
            + 're-enable inference once it passes, or pin a frontier teacher to distil into it.',
          );
          console.warn(
            `[evermind] quarantined tenant=${tenantId} project=${projectId} v=${nextVersion} `
            + `passRate=${fitness.passRate.toFixed(2)} — merged model is not fit to serve`,
          );
        }
      } catch (error) { /* best-effort: a probe failure must never wedge the merge */
        host.reportError(error, { operation: 'drain' });
      }
    }
    // Embed each text memory with the JUST-MERGED model so semantic recall (Validate)
    // only has to embed the query later — the vector is computed once, here, off the
    // recall path. isLM is guaranteed when any text entry exists (tok is loaded then).
    if (isLM) {
      const fingerprint = evermindRecallFingerprint(nextRef);
      for (const m of mergedMeta) {
        if (m.kind !== 'text') continue;
        const src = `${m.prompt ?? ''} ${m.text ?? ''}`.trim();
        if (!src) continue;
        try {
          const vector = embedForRecall(lm, tok, src);
          if (vector.length === 0 || !vector.every(Number.isFinite)) continue;
          m.emb = packVec(vector);
          m.embeddingFingerprint = fingerprint;
        } catch (error) { /* best-effort: a failed embed just falls back to lexical recall */
          host.reportError(error, { operation: 'drain' });
        }
      }
    }
    // Cache the freshly-merged model for recall on this isolate (its ref is the new
    // version, so a later merge's new ref naturally supersedes this entry).
    rememberEmbeddingModel({ ref: nextRef, version: nextVersion, lm, tok });
    // Record the merged contributions in the inspection ring, stamped with the
    // version they landed in (newest first).
    const at = Date.now();
    await host.recordRecent(mergedMeta.map((m) => ({ ...m, version: nextVersion, at })));
    // Record the measured training telemetry for this version (loss + how far the
    // neocortex weights actually moved) — the data the Knowledge Map surfaces.
    const training: TrainingPoint = {
      version: nextVersion,
      at,
      loss: batch.lossN > 0 ? batch.lossSum / batch.lossN : 0,
      seqs: batch.seqTotal,
      moved: mergedRows,
      deltaNorm,
      merged: mergedMeta.length,
    };
    await pushRing(storage, TRAINING_KEY, training, TRAINING_MAX);

    // Record the gate's pre/post check (scored above, before publishing) so the version
    // chip shows ▲ (improved / retained); a regression no longer publishes at all.
    // Best-effort: any failure just skips the point, never the merge. LM only.
    if (isLM) {
      try {
        const { baseLoss, newLoss } = merge;
        if (baseLoss != null && newLoss != null) {
          const point: EvalPoint = { version: nextVersion, at, baseLoss, newLoss, delta: baseLoss - newLoss, evalSize: evalSet.length };
          await pushRing(storage, EVAL_POINTS_KEY, point, EVAL_POINTS_MAX);
        }
        // Grow the held-out set with THIS merge's learned examples, for the NEXT merge's
        // check (kept AFTER scoring so this batch never grades its own fit).
        const fresh: EvalExample[] = mergedMeta
          .filter((m) => m.kind === 'text' && !!m.text)
          .map((m) => ({ ...(m.prompt ? { prompt: m.prompt } : {}), text: m.text!.slice(0, EVAL_TEXT_CHARS) }));
        if (fresh.length > 0) {
          await storage.put(EVAL_KEY, [...fresh, ...evalSet].slice(0, EVAL_MAX));
        }
      } catch (error) { /* best-effort: never fail the merge over an eval point */
        host.reportError(error, { operation: 'drain' });
      }
    }
    return { merged: mergedMeta.length, newVersion: nextVersion };
  } finally {
    // Surface any teacher-distillation faults from this alarm to the Quality pillar,
    // on EVERY exit path (including "nothing merged" and a throw). Collector-less
    // in-app source (`id: null`) — error_groups.collector_id is nullable — routed
    // straight to this project. Best-effort: a broken teacher must never wedge drain.
    if (batch.faultEvents.length > 0) {
      try {
        await ingestErrorEvents(host.db, host.env, { id: null, tenantId, projectId, defaultProjectId: projectId }, batch.faultEvents);
      } catch (error) { /* best-effort: the console.warn is the fallback record */
        host.reportError(error, { operation: 'drain' });
      }
    }
    // Clear only what we consumed; anything that arrived mid-merge OR was deferred
    // past the per-alarm fit cap stays queued, and we re-arm to fold it in next.
    await dropProcessed(storage, batch.processedIds);
    if ((await readPending(storage)).length > 0) await storage.setAlarm(Date.now() + DEBOUNCE_MS);
  }
  // Unreachable (every path inside the try returns); satisfies the compiler's control-flow analysis for the try/finally.
  return NOTHING_MERGED;
}
