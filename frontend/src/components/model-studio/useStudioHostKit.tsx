/**
 * The ONE builder of a `ModelStudioHost` from the frontend's own primitives — shared by the web
 * workspace (`WebStudioHost.tsx`) and the VS Code webview's Model Studio screen, which compiles
 * these same sources. A host supplies only what differs between them: its client (transport),
 * how it saves a download, how it constructs the training worker, and any dataset source only it
 * can read. Everything else — translations, formatting, error text, the UI kit, the Mamba and
 * benchmark engines (MAINT-G042), the panel-task hook and the host slots — is spelled once here.
 *
 * Imports no web-only singleton (no `apiClient`): the webview has its own transport.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { TenantRoleName } from '@builderforce/tenant-role';
import type {
  HostDatasetSource,
  ModelStudioClient,
  ModelStudioHost,
  StudioEngines,
  StudioFiles,
  StudioSlots,
  StudioTranslate,
  StudioUiKit,
  TrainingWorkerFactory,
} from '@builderforce/model-studio';
import { Select } from '@/components/Select';
import { Button } from '@/components/ui/Button';
import { LabelField } from '@/components/ui/Field';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Badge } from '@/components/ui/Badge';
import { BarChart } from '@/components/charts/BarChart';
import { HuggingFacePublishForm } from '@/components/HuggingFacePublishForm';
import { usePanelTask } from '@/hooks/usePanelTask';
import { useFormat } from '@/i18n/useFormat';
import { useErrorText } from '@/i18n/useErrorMessage';
import { filenameFromResponse } from '@/lib/download';
import { studioEngines } from '@/lib/modelStudio/studioEngines';
import { PythonTrainingImport } from './PythonTrainingImport';

/** What differs between the hosts that mount the Studio. */
export interface StudioHostBase {
  client: ModelStudioClient;
  downloadHost?: 'web' | 'vsix';
  saveBlob(blob: Blob, filename: string): void | Promise<void>;
  /** Opens a large download's destination from the click (`StudioFiles.openSaveTarget`); a host without one saves Blobs only. */
  openSaveTarget?: StudioFiles['openSaveTarget'];
  /** Opens ONE folder from the click for a multi-file export (`StudioFiles.openSaveFolder`); absent ⇒ a picker per file. */
  openSaveFolder?: StudioFiles['openSaveFolder'];
  /** Whether that folder picker exists here, without opening it (`StudioFiles.hasFolderPicker`). */
  hasFolderPicker?: StudioFiles['hasFolderPicker'];
  trainingWorker: TrainingWorkerFactory;
  runContainerTraining?: StudioEngines['runContainerTraining'];
  /** A held-out evaluation on the host's own engine (`engines.localEvaluator`); absent ⇒ the Studio's unsupported path. */
  localEvaluator?: StudioEngines['localEvaluator'];
  datasetSources?: readonly HostDatasetSource[];
  /** The person's role in the active workspace (`ModelStudioHost.role`): the web's `useRole()`, the editor's init frame. Absent = unknown. */
  role?: TenantRoleName;
}

/** The frontend design-system primitives, structurally the kit's shapes. */
export const STUDIO_UI_KIT = { Select, Button, LabelField, SegmentedControl, Badge, BarChart } as unknown as StudioUiKit;

export const STUDIO_SLOTS: StudioSlots = { PythonTrainingImport, HuggingFacePublish: HuggingFacePublishForm };

export function useStudioHostKit(base: StudioHostBase): ModelStudioHost {
  const translate = useTranslations();
  const fmt = useFormat();
  const errorText = useErrorText();
  const { client, saveBlob, openSaveTarget, openSaveFolder, hasFolderPicker, trainingWorker, runContainerTraining, localEvaluator, datasetSources, role } = base;

  return useMemo<ModelStudioHost>(() => ({
    client,
    // The root translator takes the full dotted key the Studio passes (`aiTraining.title`).
    t: (key, values) => (translate as unknown as StudioTranslate)(key, values),
    format: { number: (value, options) => fmt.number(value, options), dateTime: (value) => fmt.dateTime(value) },
    errorText,
    downloadHost: base.downloadHost ?? 'web',
    files: {
      saveBlob,
      filenameFromResponse,
      ...(openSaveTarget ? { openSaveTarget } : {}),
      ...(openSaveFolder ? { openSaveFolder } : {}),
      ...(hasFolderPicker ? { hasFolderPicker } : {}),
    },
    engines: studioEngines(trainingWorker, runContainerTraining, localEvaluator),
    ui: STUDIO_UI_KIT,
    usePanelTask,
    slots: STUDIO_SLOTS,
    ...(datasetSources ? { datasetSources } : {}),
    ...(role ? { role } : {}),
  }), [base.downloadHost, client, translate, fmt, errorText, saveBlob, openSaveTarget, openSaveFolder, hasFolderPicker, trainingWorker, runContainerTraining, localEvaluator, datasetSources, role]);
}
