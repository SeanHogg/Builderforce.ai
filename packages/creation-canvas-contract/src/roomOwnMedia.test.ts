import { describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom } from './roomDesignRead.js';
import { roomLayoutDesign } from './roomLayouts.js';
import { roomDesignOfOwnMedia } from './roomOwnMedia.js';

const isOwn = (url: string) => url.startsWith('/api/brain/uploads/');
const kitchen = canvasRoomDesignFrom(roomLayoutDesign('kitchen'));
const piece = (id: string, more: object) => ({ id, position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...more });

describe('roomDesignOfOwnMedia', () => {
  it('leaves a design without pictures and models as it is', () => {
    expect(roomDesignOfOwnMedia(kitchen, isOwn)).toEqual({ design: kitchen, dropped: 0 });
  });

  it('keeps the account\'s own media, a picture\'s piece without its picture, and no piece that is only a model', () => {
    const { design, dropped } = roomDesignOfOwnMedia({
      ...kitchen,
      furniture: [
        piece('mine', { kind: 'model', model: { url: '/api/brain/uploads/t1/part.glb', format: 'glb' } }),
        piece('theirs', { kind: 'model', model: { url: 'https://files.example/part.glb', format: 'glb' } }),
        piece('poster', { kind: 'poster', imageUrl: 'https://files.example/poster.png' }),
        piece('screen', { kind: 'screen', imageUrl: '/api/brain/uploads/t1/slide.png' }),
      ],
    }, isOwn);
    expect(dropped).toBe(2);
    expect(design.furniture.map(({ id, imageUrl, model }) => [id, imageUrl ?? model?.url])).toEqual([
      ['mine', '/api/brain/uploads/t1/part.glb'], ['poster', undefined], ['screen', '/api/brain/uploads/t1/slide.png'],
    ]);
  });
});
