// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ROOM_FURNITURE_SPECS, type RoomFurnitureKind } from '@builderforce/creation-canvas-contract';

// Outside a scene drei's DOM overlay cannot mount, and no picture loads: a URL reads as a loaded 16:9 texture.
vi.mock('@react-three/drei', () => ({ Html: () => null }));
vi.mock('./useImageTexture', () => ({ useImageTexture: (url?: string) => (url ? { image: { width: 16, height: 9 } } : null) }));

import { METAL_SURFACE, WORLD_SURFACE } from '../kit/surface';
import { RoomFurnitureMesh } from './RoomFurnitureMesh';
import { ROOM_TOKENS, composeRoomPalette, type RoomColorRole } from './roomSeating';

/** Each role painted in its own name, so a material says which role it took. */
const PALETTE = composeRoomPalette(
  Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, role])) as Record<RoomColorRole, string>, 'dark',
);

// With no WebGL root the three.js elements land in jsdom as unknown tags: React's warnings about them are not under test.
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

interface Material { color: string | null; roughness: number; metalness: number; glow: number }

/** Every lit material a piece is drawn with. */
function materialsOf(kind: RoomFurnitureKind, extra: { color?: string; imageUrl?: string } = {}): Material[] {
  const { container } = render(<RoomFurnitureMesh palette={PALETTE}
    item={{ id: kind, kind, position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra }} />);
  return [...container.getElementsByTagName('*')].filter((el) => el.localName.toLowerCase() === 'meshstandardmaterial').map((el) => ({
    color: el.getAttribute('color'), roughness: Number(el.getAttribute('roughness')), metalness: Number(el.getAttribute('metalness')), glow: Number(el.getAttribute('emissiveintensity')),
  }));
}
const coloursOf = (kind: RoomFurnitureKind) => [...new Set(materialsOf(kind).map((material) => material.color))].sort();

describe('the furniture\'s materials (mockup furnitureMesh, M:1645-1667)', () => {
  it.each([
    ['tableRound', ['metal', 'wood']], ['tableLong', ['metal', 'wood']], ['desk', ['metal', 'wood']], ['shelf', ['wood']],
    ['chair', ['fabric', 'metal']], ['stool', ['fabric', 'metal']], ['sofa', ['fabric']],
    ['counter', ['enamel', 'worktop']], ['partition', ['partition']], ['model', ['metal']],
  ] as const)('regression: a %s is painted in %j, not the room\'s greys', (kind, roles) => {
    expect(coloursOf(kind)).toEqual([...roles]);
  });

  it('regression: a plant stands in its own pot colour', () => {
    expect(coloursOf('plant')).toContain('pot');
  });

  it('regression: every material takes the World\'s matte finish, and the legs the bare metal one', () => {
    for (const material of materialsOf('chair')) {
      expect(material).toMatchObject(material.color === 'metal' ? METAL_SURFACE : WORLD_SURFACE);
    }
    for (const material of materialsOf('sofa')) expect(material).toMatchObject(WORLD_SURFACE);
  });

  it('a piece\'s own colour still wins over the palette', () => {
    expect(materialsOf('sofa', { color: '#123456' }).every((material) => material.color === '#123456')).toBe(true);
  });

  it('regression: a screen is a dark case round a lit blue face (M:1660), and a picture on it replaces the face', () => {
    const [frame, face] = materialsOf('screen');
    expect(frame).toMatchObject({ color: 'bezel', ...WORLD_SURFACE });
    expect(face).toMatchObject({ color: '#1f5fd6', glow: 0.35 });
    cleanup();
    // The picture is drawn unlit (its own material), so only the case is left lit.
    expect(materialsOf('screen', { imageUrl: 'https://files.example/slide.png' }).map((material) => material.color)).toEqual(['bezel']);
  });

  it('regression: the kinds with a natural colour take the mockup\'s', () => {
    const colours = Object.fromEntries(Object.entries(ROOM_FURNITURE_SPECS).flatMap(([kind, spec]) => (spec.color ? [[kind, spec.color]] : [])));
    expect(colours).toEqual({ whiteboard: '#f7f9fb', screen: '#1f5fd6', fridge: '#eef1f4', plant: '#3c8d4f', lamp: '#f3e7c9', rug: '#6b4c8f' });
  });
});
