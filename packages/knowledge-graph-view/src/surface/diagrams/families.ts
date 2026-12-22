/**
 * The Views menu's Diagrams, as ONE table of families (mockup DIAGRAM_FAMILIES, M:2315-2327). Each item is a catalog id
 * and how its blueprint is drawn (`kind`, a painter in `blueprint.ts`); a `route:` kind is no sheet but a view of the same
 * marks (the Sequence camera, the city). Labels: the family's shell copy key, the item's catalog name (`surface.code`).
 */
import type { DiagramId } from './catalog';

export type BlueprintKind = 'boxes' | 'nest' | 'flow' | 'lanes' | 'matrix' | 'map' | 'table';
/** A route names the camera it switches to ('transit' is the city). */
export type DiagramKind = BlueprintKind | `route:${string}`;

export type DiagramFamilyId = 'umlStructure' | 'umlBehaviour' | 'umlInteraction' | 'c4' | 'bpmn' | 'data' | 'architecture' | 'api' | 'strategy';

export interface DiagramFamily {
    id: DiagramFamilyId;
    items: readonly (readonly [DiagramId, DiagramKind])[];
}

export const DIAGRAM_FAMILIES: readonly DiagramFamily[] = [
    { id: 'umlStructure', items: [['classDiagram', 'boxes'], ['componentDiagram', 'nest'], ['packageDiagram', 'nest'], ['deploymentDiagram', 'nest'], ['objectDiagram', 'boxes']] },
    { id: 'umlBehaviour', items: [['activityDiagram', 'flow'], ['stateDiagram', 'flow'], ['useCaseDiagram', 'map']] },
    { id: 'umlInteraction', items: [['sequenceDiagram', 'route:sequence'], ['communicationDiagram', 'lanes'], ['timingDiagram', 'lanes']] },
    { id: 'c4', items: [['c4Context', 'nest'], ['c4Containers', 'nest'], ['c4Components', 'nest'], ['c4Code', 'boxes']] },
    { id: 'bpmn', items: [['bpmnProcess', 'flow'], ['bpmnCollaboration', 'lanes']] },
    { id: 'data', items: [['erd', 'table'], ['dfd', 'flow']] },
    { id: 'architecture', items: [['archimate', 'nest'], ['arc42', 'nest'], ['codeCity', 'route:transit']] },
    { id: 'api', items: [['openapi', 'table'], ['asyncapi', 'table']] },
    { id: 'strategy', items: [['wardley', 'map'], ['dsm', 'matrix']] },
];

const BY_ID = new Map(DIAGRAM_FAMILIES.flatMap((family) => family.items.map(([id, kind]) => [id, { family: family.id, kind }] as const)));

/** A diagram's family and kind; catalog ids outside the menu's table draw as boxes in no family. */
export function diagramFamilyOf(id: DiagramId): { family: DiagramFamilyId | null; kind: DiagramKind } {
    return BY_ID.get(id) ?? { family: null, kind: 'boxes' };
}

/** The camera a `route:` kind switches to, else null (the diagram is a sheet). */
export function diagramRoute(kind: DiagramKind): string | null {
    return kind.startsWith('route:') ? kind.slice('route:'.length) : null;
}
