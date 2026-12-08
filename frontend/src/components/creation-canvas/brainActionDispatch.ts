/**
 * Brain's per-object action, routed to the one handler that performs it.
 *
 * Lifted out of `CreationCanvas` (a god-component ceiling): the kind-by-kind routing is a pure function of the target object, the
 * action name and the handlers, so it is read and tested here instead of as one long branch inside the component.
 */
import type { useTranslations } from 'next-intl';
import { CARD_ACTS } from '@/domains/canvas/application/cardActs';
import { cardActFor } from '@/domains/canvas/application/CardAct';
import { defaultExportAction } from '@/lib/canvasExports';
import { CREATIVE_GENERATOR_KINDS } from '@/lib/creationObjectGroups';
import type { CreationFlowNode } from './CreationNode';
import { creationObjectDefinition } from './creationObjectRegistry';
import type { useCanvasArtifactExport } from './hooks/useCanvasArtifactExport';

/** An action Brain queued against one object on the board. */
export interface PendingBrainAction {
  objectId: string;
  action: string;
}

/** What the routing calls; each member is the canvas hook's own function, passed through unchanged. */
export interface BrainActionHandlers {
  compileWorkflow: (id: string) => unknown;
  runWorkflow: (id: string) => unknown;
  publishWebsite: (id: string) => unknown;
  publishApp: (id: string) => unknown;
  openBuild: (id: string) => unknown;
  generateVideo: (id: string) => unknown;
  convertObjectToDiagram: (id: string) => Promise<{ ok: boolean; error?: string }>;
  runCreativeAction: (id: string, action: string) => unknown;
  visualizeDataset: () => unknown;
  plotDataset: () => unknown;
  profileDataset: (id: string) => unknown;
  expandProject: () => unknown;
  compareProjects: () => unknown;
  expandMockupSet: () => unknown;
  deliverMockup: () => unknown;
  startStandup: () => unknown;
  runPollAction: (id: string, action: string) => unknown;
  openEvermindTraining: () => unknown;
  evaluateEvermind: (id: string) => unknown;
  evaluateReleaseGate: (id: string) => unknown;
  runCardActOnObject: (id: string, action: string) => unknown;
  exportArtifact: ReturnType<typeof useCanvasArtifactExport>['exportArtifact'];
  setPresentMode: (on: boolean) => void;
  setNotice: (text: string) => void;
  t: ReturnType<typeof useTranslations<'creationCanvas'>>;
}

/** Performs `pending.action` on `target`, or says (as a notice) that no delivery adapter exists for that kind and action. */
export function performBrainObjectAction(target: CreationFlowNode, pending: PendingBrainAction, handlers: BrainActionHandlers): void {
  const { action } = pending;
  const kind = target.data.kind;
  const h = handlers;
  if (kind === 'workflow' && action === 'build') void h.compileWorkflow(target.id);
  else if (kind === 'workflow' && action === 'run') h.runWorkflow(target.id);
  else if (kind === 'website' && action === 'publish') h.publishWebsite(target.id);
  else if (kind === 'build') (action === 'publish' ? h.publishApp : h.openBuild)(target.id);
  else if (kind === 'video' && action === 'generate') h.generateVideo(target.id);
  // BEFORE the creative-generator branch, which would otherwise swallow it: `image` and `cad` are both generator kinds, and
  // routing a conversion into `runCreativeAction` is why this action was advertised as connected and answered "no delivery
  // adapter" for every kind that offered it.
  else if (action === 'convert-to-diagram') {
    void h.convertObjectToDiagram(target.id).then((result) => h.setNotice(result.ok ? h.t('diagramCreatedStatus') : result.error ?? h.t('drawioAppendFailed')));
  }
  else if (CREATIVE_GENERATOR_KINDS.has(kind)) h.runCreativeAction(target.id, action);
  else if (kind === 'dataset' && action === 'visualize') h.visualizeDataset();
  else if (kind === 'dataset' && action === 'plot') h.plotDataset();
  else if (kind === 'dataset' && action === 'profile') h.profileDataset(target.id);
  else if (kind === 'project' && action === 'expand') h.expandProject();
  else if (kind === 'project' && action === 'compare') h.compareProjects();
  else if (kind === 'mockupSet' && action === 'expand') h.expandMockupSet();
  else if ((kind === 'mockup' || kind === 'mockupSet') && action === 'deliver') h.deliverMockup();
  else if (kind === 'standup' && action === 'start') h.startStandup();
  else if (kind === 'poll') void h.runPollAction(target.id, action);
  else if (kind === 'evermind' && action === 'train') h.openEvermindTraining();
  else if (kind === 'evermind' && action === 'evaluate') h.evaluateEvermind(target.id);
  else if (kind === 'testPlan' && action === 'gate') h.evaluateReleaseGate(target.id);
  // The card acts are registry entries (`domains/canvas/application/cardActs.ts`): one lookup, and the chain stops growing.
  else if (cardActFor(CARD_ACTS, kind, action)) h.runCardActOnObject(target.id, action);
  else if (action === 'export') void h.exportArtifact(target.id, defaultExportAction(kind)).then(h.setNotice);
  else if (kind === 'slides' && action === 'present') h.setPresentMode(true);
  else if (kind === 'evermind' && action === 'publish') {
    h.openEvermindTraining();
    h.setNotice(h.t('noticeUseTrainedPackage'));
  }
  else {
    h.setNotice(h.t('noticeNoDeliveryAdapter', { action, kind: creationObjectDefinition(kind).label }));
  }
}
