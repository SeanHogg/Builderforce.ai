/** The shell copy naming each diagram family of the Views menu (`DIAGRAM_FAMILIES`), and a blueprint's title block. */
import type { DiagramFamilyId } from '../surface/diagrams/families';
import type { AgentWorldCopy } from './agentWorldTypes';

export const DIAGRAM_FAMILY_COPY: Readonly<Record<DiagramFamilyId, keyof AgentWorldCopy>> = {
    umlStructure: 'diagramFamilyUmlStructure', umlBehaviour: 'diagramFamilyUmlBehaviour', umlInteraction: 'diagramFamilyUmlInteraction',
    c4: 'diagramFamilyC4', bpmn: 'diagramFamilyBpmn', data: 'diagramFamilyData', architecture: 'diagramFamilyArchitecture',
    api: 'diagramFamilyApi', strategy: 'diagramFamilyStrategy',
};

/** The sheet's title: "family · name" (the name alone outside the menu's table). */
export function blueprintTitle(copy: AgentWorldCopy, family: DiagramFamilyId | null, name: string): string {
    return family ? `${copy[DIAGRAM_FAMILY_COPY[family]]} · ${name}` : name;
}
