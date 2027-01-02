import { expect, it } from 'vitest';
import { DEFAULT_BOARD_CAMERA, storedCameraOf } from './boardCamera';

const CAMERA = { x: -900, y: -700, zoom: 1.5 };

it('gives the camera that was left, and nothing else the record has', () => {
  expect(storedCameraOf({ ...CAMERA, more: 1 } as typeof CAMERA)).toEqual(CAMERA);
  expect(storedCameraOf({ ...CAMERA, zoom: '1' })).toBeUndefined();
  expect(storedCameraOf(null)).toBeUndefined();
  expect(storedCameraOf(DEFAULT_BOARD_CAMERA)).toBeUndefined();
});

it('regression: a view a person looked at themselves is still known as theirs when it is read', () => {
  expect(storedCameraOf({ ...CAMERA, own: true })).toEqual({ ...CAMERA, own: true });
  expect(storedCameraOf({ ...CAMERA, own: 'yes' })).not.toHaveProperty('own');
  expect(storedCameraOf(CAMERA)).not.toHaveProperty('own');
});
