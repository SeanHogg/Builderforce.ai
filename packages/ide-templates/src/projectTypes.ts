/**
 * The editor project types and their starter actions.
 *
 * A host (the VS Code extension's `builderforce.newAiProject` command and its
 * walkthrough) renders this list and runs each entry's `firstRun`; adding a type is
 * adding an entry here plus its label keys in the host's catalogs. The package has no
 * i18n, so an entry carries KEYS (`labelKey`, `descriptionKey`) that the host resolves.
 *
 * `modality` is a project modality id the API accepts on `POST /api/projects`
 * (`IDE_MODALITIES` in `api/src/application/project/ideProjectBinding.ts`; the web
 * registry is `frontend/src/lib/modality.ts`).
 */

/** A step run after the project exists. Discriminated on `kind`. */
export type ProjectTypeAction =
  /** Run an editor command. `labelKey` names the option when it sits inside a `choice`. */
  | { kind: 'command'; command: string; labelKey?: string }
  /** Open a web-app path in the browser; `{projectId}` is replaced by the new project's id. */
  | { kind: 'openWeb'; path: string }
  /** Let the person pick the model the project will use. */
  | { kind: 'pickModel' }
  /** Offer the options as a choice and run the one picked. */
  | { kind: 'choice'; placeholderKey: string; options: readonly ProjectTypeAction[] }
  /** "Get this machine ready": download a local model that fits this device, with progress. */
  | { kind: 'prepareDevice' }
  /** Offer "Try it on this machine" (the picked model in chat, run locally), or go on with
   *  the rest of the first run under `continueLabelKey`. */
  | { kind: 'offerTryOnDevice'; continueLabelKey: string };

/**
 * The on-device steps a type adds around its `firstRun` — the same two steps for every
 * type that runs a model locally, so they are DATA here and one expansion
 * ({@link firstRunSteps}), never a branch per type in a host.
 */
export interface DeviceSteps {
  /** Run "Get this machine ready" before the first run. */
  prepare: boolean;
  /** Right after the model pick, offer to try the model on this machine. */
  tryAfterPick?: { continueLabelKey: string };
}

export type ProjectTypeId = 'ai-scratch' | 'ai-existing' | 'ai-knowledge-pack' | 'roblox' | 'movie';

export type ProjectTypeModality = 'evermind' | 'finetune' | 'roblox' | 'video';

export interface CanvasProjectStarter {
  kind: 'video';
  icon: string;
  href: string;
}

export interface ProjectTypeEntry {
  id: ProjectTypeId;
  labelKey: string;
  descriptionKey: string;
  modality: ProjectTypeModality;
  firstRun: readonly ProjectTypeAction[];
  /** On-device steps run around `firstRun`; a host runs {@link firstRunSteps}. */
  deviceSteps?: DeviceSteps;
  editorExtension?: string;
  canvasStarter?: CanvasProjectStarter;
}

const movieStarter = { kind: 'video', icon: '▶', href: '/create/new?starter=movie' } as const;

export const PROJECT_TYPES: readonly ProjectTypeEntry[] = [
  {
    id: 'roblox',
    labelKey: 'projectType.roblox.label',
    descriptionKey: 'projectType.roblox.description',
    modality: 'roblox',
    editorExtension: 'builderforce.spawn',
    firstRun: [{ kind: 'command', command: 'spawn.open' }],
  },
  {
    id: 'movie',
    labelKey: 'projectType.movie.label',
    descriptionKey: 'projectType.movie.description',
    modality: 'video',
    canvasStarter: movieStarter,
    firstRun: [{ kind: 'openWeb', path: `${movieStarter.href}&projectId={projectId}` }],
  },
  {
    id: 'ai-scratch',
    labelKey: 'projectType.aiScratch.label',
    descriptionKey: 'projectType.aiScratch.description',
    modality: 'evermind',
    // The Evermind sidebar view; VS Code registers `<viewId>.focus` for every view.
    firstRun: [{ kind: 'command', command: 'builderforce.evermind.focus' }],
  },
  {
    id: 'ai-existing',
    labelKey: 'projectType.aiExisting.label',
    descriptionKey: 'projectType.aiExisting.description',
    modality: 'finetune',
    // `/create/build/<id>` opens the durable project on its canvas board; the project's modality picks the Finetune panels.
    firstRun: [{ kind: 'pickModel' }, { kind: 'openWeb', path: '/create/build/{projectId}' }],
    deviceSteps: { prepare: true, tryAfterPick: { continueLabelKey: 'projectType.aiExisting.finetune' } },
  },
  {
    id: 'ai-knowledge-pack',
    labelKey: 'projectType.aiKnowledgePack.label',
    descriptionKey: 'projectType.aiKnowledgePack.description',
    modality: 'evermind',
    firstRun: [
      {
        kind: 'choice',
        placeholderKey: 'projectType.aiKnowledgePack.choice',
        options: [
          { kind: 'command', command: 'builderforce.createKnowledgePack', labelKey: 'projectType.aiKnowledgePack.create' },
          { kind: 'command', command: 'builderforce.loadKnowledgePack', labelKey: 'projectType.aiKnowledgePack.load' },
        ],
      },
    ],
    // A pack is embedded on this machine by the local engine's Bonsai.
    deviceSteps: { prepare: true },
  },
];

const PREPARE_DEVICE: ProjectTypeAction = { kind: 'prepareDevice' };

/** The steps a host runs for `type`: its `firstRun` with its on-device steps put in place. */
export function firstRunSteps(type: Pick<ProjectTypeEntry, 'firstRun' | 'deviceSteps'>): readonly ProjectTypeAction[] {
  const steps = type.deviceSteps;
  if (!steps) return type.firstRun;
  const out: ProjectTypeAction[] = steps.prepare ? [PREPARE_DEVICE] : [];
  for (const action of type.firstRun) {
    out.push(action);
    if (action.kind === 'pickModel' && steps.tryAfterPick) {
      out.push({ kind: 'offerTryOnDevice', continueLabelKey: steps.tryAfterPick.continueLabelKey });
    }
  }
  return out;
}

/** The entry with this id, or undefined. */
export function projectTypeById(id: string | null | undefined): ProjectTypeEntry | undefined {
  return PROJECT_TYPES.find((type) => type.id === id);
}

/** A path template with `{projectId}` filled in. */
export function projectTypePath(template: string, projectId: number | string): string {
  return template.replace(/\{projectId\}/g, encodeURIComponent(String(projectId)));
}
