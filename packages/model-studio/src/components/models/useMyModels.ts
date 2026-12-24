/**
 * "My models" data: the tenant's artifacts (`GET /api/models/artifacts`) and the four things a
 * person does to one — score it on its held-out split, register it onto a tenant model slug,
 * download its files, download the notebook of the job that trained it. Every action reports its
 * failure; nothing is swallowed.
 *
 * Promoted: the API does not list which tenant model points at an artifact, so an artifact shows as
 * promoted only after a register in this session whose promotion gate passed (or that ran with no
 * gate). A reload forgets it until such a read exists.
 */
import { useCallback, useEffect, useState } from 'react';
import { useStudioHost } from '../../host/ModelStudioHost';
import { isTraceId, randomTraceId, type OwnModelSpan } from '@builderforce/model-artifact';
import type { ModelArtifactView } from '../../client';
import { StudioError } from '../../studioError';
import { openArtifactExport, saveArtifactFile } from './saveArtifactFile';

export type ModelAction = 'evaluate' | 'register' | 'export' | 'notebook';

export interface ModelActionState {
  artifactId: string;
  action: ModelAction;
}

export function useMyModels() {
  const { client, files, errorText } = useStudioHost();
  const [artifacts, setArtifacts] = useState<ModelArtifactView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ModelActionState | null>(null);
  const [promoted, setPromoted] = useState<ReadonlyMap<string, string>>(new Map());
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let live = true;
    client.listArtifacts()
      .then((list) => { if (live) setArtifacts(list); })
      .catch((e: unknown) => {
        if (!live) return;
        setArtifacts([]);
        setError(errorText(e));
      });
    return () => { live = false; };
  }, [client, errorText, reloadKey]);

  const reload = useCallback(() => {
    setError(null);
    setReloadKey((k) => k + 1);
  }, []);

  /** Runs one action on one artifact; true when it finished. */
  const act = useCallback(async (artifactId: string, action: ModelAction, work: () => Promise<void>): Promise<boolean> => {
    setBusy({ artifactId, action });
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, [errorText]);

  const evaluate = useCallback((artifact: ModelArtifactView) => act(artifact.id, 'evaluate', async () => {
    if (!artifact.sourceDatasetId) throw new StudioError('noEvaluationDataset');
    await client.evaluateArtifact(artifact.id, artifact.sourceDatasetId);
    setReloadKey((k) => k + 1);
  }), [act, client]);

  const register = useCallback((artifact: ModelArtifactView, slug: string) => act(artifact.id, 'register', async () => {
    const result = await client.registerArtifact(slug, artifact.id, artifact.sourceDatasetId ?? undefined);
    if (!result.promotion || result.promotion.promote) {
      setPromoted((prev) => new Map(prev).set(artifact.id, result.model.slug));
    }
  }), [act, client]);

  const exportFiles = useCallback((artifact: ModelArtifactView) => act(artifact.id, 'export', async () => {
    const manifestFiles = artifact.manifest.files;
    // FIRST, still inside the click (no await before it): open the export's destination — one
    // folder for several large files, else a picker per large file — so a browser picker keeps
    // the click's user activation. Nothing is fetched yet.
    const destination = await openArtifactExport(manifestFiles, files);
    // Each file is verified against its manifest digest while it streams; one that does not match is never saved.
    // The span ALWAYS posts: an artifact with no journey trace gets a minted one (the tenantRowTraceId rule).
    const span = {
      traceId: isTraceId(artifact.traceId) ? artifact.traceId : randomTraceId(),
      post: (s: OwnModelSpan) => void client.postOwnModelSpan(s).catch((e: unknown) => console.warn('model-studio: download span not recorded', errorText(e))),
    };
    try {
      for (const [index, file] of manifestFiles.entries()) {
        const target = await destination.targetOf(index);
        // The person dismissed this file's save dialog: nothing to fetch for it.
        if (target === 'cancelled') continue;
        const res = await client.artifactFile(artifact.id, file.path);
        if (!res.ok) throw new StudioError('artifactDownloadFailed', res.status);
        await saveArtifactFile(res, file, files, target, span);
      }
    } catch (error) {
      // Nothing half-exported stays: unreached targets are aborted, a folder export's files removed.
      await destination.abort(error);
      throw error;
    }
  }), [act, client, files, errorText]);

  const notebook = useCallback((artifact: ModelArtifactView) => act(artifact.id, 'notebook', async () => {
    const jobId = artifact.sourceJobId;
    if (!jobId) throw new StudioError('noTrainingJob');
    const res = await client.trainingNotebook(jobId, []);
    await files.saveBlob(await res.blob(), files.filenameFromResponse(res, `training-${jobId}.ipynb`));
  }), [act, client, files]);

  return {
    artifacts: artifacts ?? [],
    loading: artifacts === null,
    error,
    busy,
    promoted,
    reload,
    evaluate,
    register,
    exportFiles,
    notebook,
  };
}

export type MyModelsState = ReturnType<typeof useMyModels>;
