/**
 * Sell from the World (mockup M:773, M:3989): a room whose pieces stand out in the world (a v2 design, `roomWorldPlacement.ts`)
 * goes on sale like any room. A piece standing outside HQ on purpose is not furniture through a wall; a piece centred on the floor
 * that crosses a wall still is, in a v2 design as in a v1 one.
 */

import { describe, expect, it } from 'vitest';
import { ROOM_DESIGN_WORLD_SCHEMA_VERSION, type StageCheck } from '@builderforce/creation-canvas-contract';
import { runStageChecks, type StageInput } from './stageChecks';

function room(roomDesign: Record<string, unknown>): StageInput {
  return {
    listingKind: 'room',
    objectKind: 'room',
    objects: [{ id: 'obj-room', kind: 'room', canvasData: { kind: 'room', title: 'HQ', roomDesign }, content: null }],
    priceCents: 0,
    trial: 'preview',
    strippedFields: [],
  };
}

const bounds = (checks: StageCheck[]) => checks.find((check) => check.code === 'space.bounds')?.severity;
const design = (schemaVersion: number, furniture: unknown[]) => ({ schemaVersion, layout: 'custom', floor: { width: 14, depth: 10 }, wall: { height: 4 }, furniture });

describe('space harness: pieces in the world', () => {
  it('regression: a v2 room with a piece standing outside HQ passes the walls check', async () => {
    const checks = await runStageChecks(room(design(ROOM_DESIGN_WORLD_SCHEMA_VERSION, [{ kind: 'plant', position: [20, 0, -15], yaw: 0, scale: [1, 1, 1] }])));
    expect(bounds(checks)).toBe('pass');
  });

  it('still refuses, in a v2 room, a piece centred on the floor that crosses a wall', async () => {
    const checks = await runStageChecks(room(design(ROOM_DESIGN_WORLD_SCHEMA_VERSION, [{ kind: 'sofa', position: [6.5, 0, 0], yaw: 0, scale: [4, 1, 1] }])));
    expect(bounds(checks)).toBe('block');
  });

  it('regression: a v2 piece centred JUST off the floor whose footprint straddles the wall is refused', async () => {
    const checks = await runStageChecks(room(design(ROOM_DESIGN_WORLD_SCHEMA_VERSION, [{ kind: 'sofa', position: [7.2, 0, 0], yaw: 0, scale: [1, 1, 1] }])));
    expect(bounds(checks)).toBe('block');
    expect(checks.find((check) => check.code === 'space.bounds')?.label).toMatch(/through a wall/);
  });

  it('a v2 piece wholly outside, turned, passes and the pass says none is through a wall', async () => {
    const checks = await runStageChecks(room(design(ROOM_DESIGN_WORLD_SCHEMA_VERSION, [{ kind: 'sofa', position: [12, 0, 0], yaw: Math.PI / 2, scale: [1, 1, 1] }])));
    expect(bounds(checks)).toBe('pass');
    expect(checks.find((check) => check.code === 'space.bounds')?.label).toMatch(/none through a wall/);
  });

  it('regression: a v1 room reads its pieces onto the floor, as before', async () => {
    const checks = await runStageChecks(room(design(1, [{ kind: 'plant', position: [20, 0, -15], yaw: 0, scale: [1, 1, 1] }])));
    // Clamped to the corner (7, -5): the plant's footprint crosses the corner's walls, the v1 reading unchanged.
    expect(bounds(checks)).toBe('block');
  });
});
