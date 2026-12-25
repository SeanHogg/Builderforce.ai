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
import {
  artifactFormat,
  manifestWithTrace,
  cancelBodyThenThrow,
  cleanUpThenThrow,
  digestAlgSummary,
  downloadTraceOf,
  randomTraceId,
  withDownloadSpan,
  type ArtifactFile,
  type ExpectedArtifactDigest,
  type OwnModelSpan,
} from '@builderforce/model-artifact';
import type { ModelArtifactView } from '../../client';
import { StudioError } from '../../studioError';
import { BLOB_SAVE_MAX_BYTES, openArtifactExport, saveArtifactFile, savedFileName, type BlobThreshold } from './saveArtifactFile';

export type ModelAction = 'evaluate' | 'register' | 'export' | 'notebook';

export interface ModelActionState {
  artifactId: string;
  action: ModelAction;
}

/** The Blob threshold is injectable (a test drives the large-file paths with small files). */
export type UseMyModelsOptions = BlobThreshold;

export function useMyModels({ blobMaxBytes = BLOB_SAVE_MAX_BYTES }: UseMyModelsOptions = {}) {
  const { client, files, errorText, downloadHost } = useStudioHost();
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
    // Only the files actually fetched count (`files`, `bytes`): one whose save dialog was dismissed
    // moved no bytes, so a `verified` span names what was verified, never the whole manifest. The
    // download outcome has only `verified` / `failed`, and the span no skipped-count attribute.
    const fetched: ArtifactFile[] = [];
    // The person dismissed the destination picker by throwing `AbortError`: nothing was downloaded.
    let dismissed = false;
    // ONE span for the whole export — opening its destination included — verified only when every
    // fetched file was, on the artifact's journey: the manifest's own trace wins, else the view's
    // (`downloadTraceOf`, the one rule), else a minted one (the tenantRowTraceId rule). A failure
    // always posts, a destination that failed to open too; an export the person cancelled outright
    // (nothing fetched, nothing failed) downloaded nothing and posts no span — the download outcome
    // has no `cancelled`, and a "verified" 0-file download would be a lie.
    const span = {
      traceId: downloadTraceOf(artifact.manifest, artifact.traceId) ?? randomTraceId(),
      post: (s: OwnModelSpan) => {
        if (dismissed || (s.error === undefined && fetched.length === 0)) return;
        void client.postOwnModelSpan(s).catch((e: unknown) => console.warn('model-studio: download span not recorded', errorText(e)));
      },
    };
    const resolved: ExpectedArtifactDigest[] = [];
    const metrics = () => ({
      host: downloadHost ?? 'web',
      files: fetched.length,
      bytes: fetched.reduce((sum, file) => sum + file.bytes, 0),
      digestAlg: digestAlgSummary(resolved),
    });
    const saved: string[] = [];
    await withDownloadSpan(span, metrics, async () => {
      // FIRST, still inside the click (no await before it: `act` and `withDownloadSpan` both call
      // their work synchronously): open the export's destination — one folder for several large
      // files, else a picker per large file — so a browser picker keeps the click's user
      // activation. Nothing is fetched yet.
      // The web can write an installable store directory. The editor has its own install action.
      const install = downloadHost === 'web' && artifactFormat(artifact.format).runsOn.includes('bfi')
        ? manifestWithTrace(artifact.manifest, span.traceId) : undefined;
      if (install && (install.id !== artifact.id || install.format !== artifact.format)) throw new StudioError('artifactPathUnsafe', artifact.id);
      const destination = await openArtifactExport(manifestFiles, files, { blobMaxBytes, install }).catch((error: unknown) => {
        dismissed = (error as { name?: unknown } | null)?.name === 'AbortError';
        throw error;
      });
      try {
        for (const [index, file] of manifestFiles.entries()) {
          const target = await destination.targetOf(index);
          // The person dismissed this file's save dialog: nothing to fetch for it.
          if (target === 'cancelled') continue;
          fetched.push(file);
          const res = await client.artifactFile(artifact.id, file.path);
          // A refused response's body is released before the refusal propagates.
          if (!res.ok) await cancelBodyThenThrow(res, new StudioError('artifactDownloadFailed', res.status));
          // Each file is verified against its manifest digest while it streams; one that does not match is never saved.
          await saveArtifactFile(res, file, files, target, { blobMaxBytes, resolved });
          saved.push(savedFileName(file));
        }
        // Every file committed: a folder export is marked finished, so the host never discards it later.
        // Inside the try: a finish that fails is the export's failure (its folder is then discarded).
        await destination.finish();
      } catch (error) {
        // A per-file export keeps what it already saved: the person is told which files those are.
        const failure = destination.keepsSaved && saved.length > 0
          ? Object.assign(new StudioError('artifactExportIncomplete', saved.join(', ')), { cause: error })
          : error;
        // Every target still open is aborted (a folder export's files are all removed); an abort
        // that fails is reported, and the failure above is the one the person is shown.
        await cleanUpThenThrow(failure, () => destination.abort(error));
      }
    });
  }), [act, client, files, errorText, blobMaxBytes, downloadHost]);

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
