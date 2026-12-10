import { describe, expect, it } from 'vitest';
import { composeKit } from '@builderforce/ide-templates/kits';
import { mentionedBoardAgents, mentionedWorkforceAgents } from './agentMentions';
import { boardAgentOccupants, boardAgents } from './boardAgents';
import {
  appManifestAgentNodes,
  isProjectedAgentNode,
  manifestAgentCards,
  manifestAgentIdOf,
  manifestAgents,
  projectedManifestAgent,
} from './manifestAgents';
import { roomStationInstances } from './roomStations';

/**
 * ONE PROJECTION, EVERY SURFACE (Agent World phase C). `/starter-kit growth-workforce` on an empty board: the app's
 * files live in a workspace, so the board holds NO code card and the manifest arrives as `appManifest` text. Each
 * surface below is fed exactly what its host feeds it (`useCanvasBrainSurface`, `CreationCanvas`, `roomStations`),
 * and each must name the same agents by the same `manifest:<id>` node.
 */
const kit = composeKit('growth-workforce');
const appManifest = kit.manifestText;
const declaredIds = Object.keys(kit.manifest.agents ?? {});
const EMPTY_BOARD: ReadonlyArray<{ id: string; data: { kind: string; [key: string]: unknown } }> = [];

describe('appManifestAgentNodes — the projection', () => {
  it('projects each declared agent as one read-only agent node keyed manifest:<id>, in declaration order', () => {
    expect(declaredIds).toHaveLength(5);
    const nodes = appManifestAgentNodes(EMPTY_BOARD, appManifest);
    expect(nodes.map((node) => node.id)).toEqual(declaredIds.map((id) => `manifest:${id}`));
    for (const node of nodes) {
      expect(node.data).toMatchObject({ kind: 'agent', projected: true, agentRef: node.id, title: node.data.manifestAgent.id });
      expect(manifestAgentIdOf(node.id)).toBe(node.data.manifestAgent.id);
      expect(isProjectedAgentNode(node)).toBe(true);
      expect(projectedManifestAgent(node)).toBe(node.data.manifestAgent);
    }
    expect(nodes.map((node) => node.data.manifestAgent)).toEqual(manifestAgents(EMPTY_BOARD, appManifest));
  });

  it('reads nothing from a missing or unparsable manifest, and a card is never a projection', () => {
    expect(appManifestAgentNodes(EMPTY_BOARD, null)).toEqual([]);
    expect(appManifestAgentNodes(EMPTY_BOARD, '{ not json')).toEqual([]);
    expect(isProjectedAgentNode({ data: { kind: 'agent', title: 'Ada' } })).toBe(false);
    expect(projectedManifestAgent({ data: { kind: 'agent', title: 'Ada' } })).toBeNull();
  });
});

describe('every surface derives from the projection', () => {
  const nodes = appManifestAgentNodes(EMPTY_BOARD, appManifest);
  const nodeIds = nodes.map((node) => node.id);

  it('the board: one fixed card per node, with no code card on it', () => {
    const cards = manifestAgentCards(EMPTY_BOARD.map((node) => ({ ...node, position: { x: 0, y: 0 } })), nodes);
    expect(cards.map((card) => card.id)).toEqual(nodeIds);
    expect(cards.every((card) => card.type === 'creation' && !card.draggable && !card.deletable && !card.connectable)).toBe(true);
    expect(EMPTY_BOARD.some((node) => node.data.kind === 'code')).toBe(false);
  });

  it('the room: one agents desk per node, keyed by the node and its declaration', () => {
    const desks = roomStationInstances(EMPTY_BOARD, undefined, { appManifest }).filter((instance) => instance.station === 'agents');
    expect(desks.map((desk) => desk.objectId)).toEqual(nodeIds);
    expect(desks.map((desk) => desk.resourceId)).toEqual(declaredIds);
    expect(desks.map((desk) => desk.key)).toEqual(declaredIds.map((id) => `agents:${id}`));
  });

  it('the room figures: the seated agents (boardAgents over cards + projection) are the nodes, one occupant each', () => {
    const seated = boardAgents([...EMPTY_BOARD, ...nodes]);
    expect(seated.map((agent) => agent.objectId)).toEqual(nodeIds);
    expect(seated.map((agent) => agent.ref)).toEqual(nodeIds);
    const occupants = boardAgentOccupants(seated);
    expect(occupants).toHaveLength(nodeIds.length);
    expect(occupants.every((occupant) => occupant.kind === 'agent')).toBe(true);
    expect(occupants.map((occupant) => occupant.userId)).toEqual(nodeIds.map((id) => `agent:${id}`));
  });

  it('the chat: each projected agent is an @ mention target, as a board agent and as a workforce agent', () => {
    const seated = boardAgents(nodes);
    for (const node of nodes) {
      const id = node.data.manifestAgent.id;
      expect(mentionedBoardAgents(`@${id} what is next?`, seated).map((agent) => agent.objectId)).toEqual([node.id]);
      const workforce = nodes.map((candidate) => ({ id: candidate.data.manifestAgent.id, role: candidate.data.role }));
      expect(mentionedWorkforceAgents(`@${id} what is next?`, workforce).map((agent) => agent.id)).toEqual([id]);
    }
  });

  it('the board card manifest wins over the workspace text, on every surface alike', () => {
    const cardManifest = JSON.stringify({ version: 1, name: 'cards', services: {}, agents: { scout: { role: 'research' } } });
    const board = [{ id: 'code-1', data: { kind: 'code', title: 'builderforce.json', path: '.builderforce/builderforce.json', content: cardManifest } }];
    const fromCards = appManifestAgentNodes(board, appManifest);
    expect(fromCards.map((node) => node.id)).toEqual(['manifest:scout']);
    const desks = roomStationInstances(board, undefined, { appManifest }).filter((instance) => instance.station === 'agents');
    expect(desks.map((desk) => desk.objectId)).toEqual(['manifest:scout']);
    expect(boardAgents([...board, ...fromCards]).map((agent) => agent.objectId)).toEqual(['manifest:scout']);
  });
});
