import { describe, expect, it } from 'vitest';
import { slideDeckForTurn } from './slideDelivery';

describe('slide delivery', () => {
  it('extracts the authored outline and keeps long sections across pages', () => {
    const bullets = Array.from({ length: 14 }, (_, i) => '* Item ' + i);
    const deck = slideDeckForTurn('Make a PowerPoint', [
      'Here is an outline', '---', '## Evermind', '**(Slide 1: Title Slide)**',
      '* **Subtitle:** Status', '---', '## Work', ...bullets, '* **Visual:** Chart',
    ].join('\n'));
    expect(deck?.title).toBe('Evermind');
    expect(deck?.markdown).not.toContain('Here is');
    expect(deck?.markdown.match(/^## Work$/gm)).toHaveLength(2);
    expect(deck?.markdown).toContain('- Item 13');
    expect(deck?.markdown).toContain('Note: Visual: Chart');
  });
  it('supports numbered slides and plain responses without model tools', () => {
    expect(slideDeckForTurn('Build a slide deck', 'Slide 1: Intro\nHello\nSlide 2: End\nBye')?.markdown)
      .toBe('## Intro\n- Hello\n\n## End\n- Bye');
    expect(slideDeckForTurn('Status', 'Progress '.repeat(100), true)?.markdown).toContain('## Status');
  });
  it('leaves questions, exclusions and ordinary chat alone', () => {
    for (const ask of ['How do I make slides?', "Don't create a presentation", 'Discuss the pitch deck']) {
      expect(slideDeckForTurn(ask, '## Intro\n- Hello')).toBeNull();
    }
  });
});
