/**
 * ModelStudioScreen — the VS Code (and so Synapse) host of the ONE Model Studio
 * (`@builderforce/model-studio`, docs/specs/own-model.md §5): the SAME container the web
 * workspace mounts, over this webview's own ports.
 *
 *  - transport: the webview bearer fetch (`authedFetch` / `authedResponse`), the same `/api/*`
 *    contract the web client calls;
 *  - translations: the web catalogs (`canvasMessages`, trimmed to the Studio's namespaces in
 *    `vite.config.ts`) through use-intl, so `useStudioHostKit` reads them like the web does;
 *  - training worker: the package's worker bundle wrapped in the same-origin `blob:` module
 *    every webview worker uses (`resourceModuleWorker`);
 *  - saving: the extension host's save dialog (`modelStudio.saveFile`; a large artifact streams in
 *    chunks, `modelStudio.saveFileOpen/Chunk/Close`), and ONE folder dialog for a multi-file export
 *    (`modelStudio.saveFolderOpen/File/Discard`);
 *  - a dataset source only the editor has: the Teach recordings (`modelStudio.teachRows`, OWN-G008);
 *  - the workspace role for the role gates: the host's `modelStudio.role` frame (`modelStudioRole.ts`);
 *  - local evaluation of GGUF / base+LoRA artifacts on the host's native engine
 *    (`modelStudio.localEval`; the web host has no such engine and keeps the unsupported path).
 */
import { useEffect, useMemo } from 'react';
import { IntlProvider, useTranslations } from 'use-intl';
import { ContainerPanel, ModelStudio, ModelStudioHostProvider, createModelStudioClient, isModelStudioTab, type HostDatasetSource, type StudioEngines, type StudioLocalEvaluator, type StudioLocalEvalOutcome } from '@builderforce/model-studio';
import type { DatasetRow } from '@builderforce/model-artifact';
import { bytesToBase64 } from '@builderforce/base64-bytes';
import { filenameFromResponse } from '@/lib/download';
import { useStudioHostKit } from '@/components/model-studio/useStudioHostKit';
// The worker bundle's URL (Vite `worker.format: 'es'`), a webview resource URI — as `bfiWorker` in `engines/pageEngines.ts`.
import { runContainerTraining } from '@/lib/modelStudio/containerTraining';
import containerUrl from '../../../../../frontend/scripts/containerProcess.ts?worker&url';
import trainingWorkerUrl from '../../../../../packages/model-studio/src/engine/training.worker.ts?worker&url';
import { authedFetch, authedResponse } from '../bridge/authedFetch';
import { getToken, refreshToken, request, type InitData } from '../bridge/vscodeBridge';
import { canvasMessages } from '../canvas/CanvasScreenProviders';
import { resourceModuleWorker } from '../engines/resourceModuleWorker';
import { createSaveFolderOpener, createSaveTargetOpener } from './modelStudioChunkedSave';
import { useModelStudioRole } from './modelStudioRole';

/** A large artifact's save dialog opens from the click, then it streams to the host in chunks (stable reference: the kit memoises on it). */
const openSaveTarget = createSaveTargetOpener(request);
/** A multi-file export's ONE folder dialog; each file then streams into it the same way (stable reference too). */
const openSaveFolder = createSaveFolderOpener(request);
/** The editor always has a folder dialog. */
const hasFolderPicker = () => true;

/**
 * A 50-row × 4-arm evaluation on a CPU runs for many minutes, and the host keeps scoring after the
 * bridge's shared five-minute budget would have rejected — so THIS request carries its own budget
 * (a `BridgeRequestOptions.timeoutMs`; every other bridge request keeps the shared one).
 */
const LOCAL_EVAL_TIMEOUT_MS = 30 * 60_000;

/**
 * The Studio's local-evaluator port over the bridge: the host's native engine answers
 * (`modelStudioPanel.ts`); refusals arrive as data in the outcome. Stable reference: the kit
 * memoises the engines on it.
 */
const localEvaluator: StudioLocalEvaluator = {
  evaluate: (evalRequest) => request<StudioLocalEvalOutcome>('modelStudio.localEval', { request: evalRequest }, { timeoutMs: LOCAL_EVAL_TIMEOUT_MS }),
};

/** `local`: no account, no project or no connection, so only what runs on this computer. */
export function ModelStudioScreen({ init, local }: { init: InitData; local: boolean }) {
  const { locale, messages } = canvasMessages(init);
  // The Studio's panels use the board's theme tokens; the editor's theme picks which palette.
  useEffect(() => {
    document.documentElement.dataset.theme = init.colorTheme === 'light' ? 'light' : 'dark';
  }, [init.colorTheme]);
  return (
    <IntlProvider locale={locale} messages={messages}>
      <ModelStudioMount init={init} local={local} />
    </IntlProvider>
  );
}

function ModelStudioMount({ init, local }: { init: InitData; local: boolean }) {
  const t = useTranslations('modelStudioHost');
  const client = useMemo(() => {
    const onUnauthorized = () => refreshToken();
    const json = authedFetch(init.baseUrl, getToken, onUnauthorized);
    const raw = authedResponse(init.baseUrl, getToken, onUnauthorized);
    return createModelStudioClient({
      transport: {
        json: (path, requestInit) => json(path, requestInit),
        text: async (path, requestInit) => (await raw(path, requestInit)).text(),
        stream: (path, requestInit) => raw(path, requestInit),
        reportError: (what, error) => console.error(`[builderforce] ${what}`, error),
      },
      filenameFromResponse,
    });
  }, [init.baseUrl]);
  const datasetSources = useMemo<readonly HostDatasetSource[]>(() => [{
    id: 'teach-recordings',
    label: t('teachRecordings'),
    description: t('teachRecordingsDescription'),
    loadRows: () => request<DatasetRow[]>('modelStudio.teachRows'),
  }], [t]);
  // PythonTrainingImport reads the blueprint through this client (`fetchProjectBlueprint`), so every slot mounts here.
  // The host's read of the workspace role, sent after `init` (`modelStudio.role`); unknown until then, so every gate starts enabled.
  const role = useModelStudioRole();
  const host = useStudioHostKit({ downloadHost: 'vsix', client, saveBlob, openSaveTarget, openSaveFolder, hasFolderPicker, trainingWorker, runContainerTraining: trainLocally, localEvaluator, datasetSources, role });

  if (init.trainingCoach) {
    const coach = { ...init.trainingCoach, recommend: (summary: string) => request<string>('modelStudio.coach', { summary }) };
    return <ModelStudioHostProvider host={host}>
      <ContainerPanel projectId="local" run={trainLocally} coach={coach} />
    </ModelStudioHostProvider>;
  }
  const tab = init.modelStudioTab && isModelStudioTab(init.modelStudioTab) ? init.modelStudioTab : 'overview';
  return (
    <ModelStudioHostProvider host={host}>
      {/* Keyed by the requested tab: a second `openModelStudio` with another tab re-opens on it. */}
      <ModelStudio key={tab} projectId={local ? 'local' : init.project!.id} local={local} initialTab={tab} />
    </ModelStudioHostProvider>
  );
}

/** Saved by the extension host: a webview cannot write a file or follow a download link. */
async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const base64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
  await request<{ saved: boolean }>('modelStudio.saveFile', { filename, base64 });
}

/** The browser LoRA training worker, one per run. */
function trainingWorker(): Worker {
  return resourceModuleWorker(trainingWorkerUrl, 'model-studio-training');
}

/** Use the packaged module worker under the existing webview policy. */
const trainLocally: NonNullable<StudioEngines['runContainerTraining']> = (input, base, signal) =>
  runContainerTraining(input, base, signal, () => resourceModuleWorker(containerUrl, 'model-studio-container'));
