import type { IconName } from '@builderforce/design-system/react';
import type { DIAGRAM_FAMILIES } from '../surface/diagrams/families';

type DiagramId = (typeof DIAGRAM_FAMILIES)[number]['items'][number][0];

/** The icon each diagram of the Views menu wears; no two of one family share one. */
export const DIAGRAM_ICONS: Partial<Readonly<Record<DiagramId, IconName>>> = {
    classDiagram: 'template', componentDiagram: 'apps', packageDiagram: 'folder', deploymentDiagram: 'monitor', objectDiagram: 'three-d',
    activityDiagram: 'activity', stateDiagram: 'automation', useCaseDiagram: 'person',
    sequenceDiagram: 'sequence', communicationDiagram: 'message', timingDiagram: 'clock',
    c4Context: 'globe', c4Containers: 'workspace', c4Components: 'apps', c4Code: 'code',
    bpmnProcess: 'workflow', bpmnCollaboration: 'people',
    erd: 'database', dfd: 'branch',
    archimate: 'depth', arc42: 'document', codeCity: 'world-surface',
    openapi: 'braces', asyncapi: 'zap',
    wardley: 'compass', dsm: 'hash',
};
