import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon, iconComponent } from './Icon';

describe('<Icon>', () => {
  it('draws a line icon on the 24 grid with the stroke on the root', () => {
    const { container } = render(<Icon name="home" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('width')).toBe('20');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('path')).not.toBeNull();
  });

  it('draws a glyph on the 16 grid with no root stroke, so it states its own', () => {
    const { container } = render(<Icon name="minimap" size={15} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
    expect(svg.getAttribute('stroke')).toBeNull();
    expect(svg.getAttribute('width')).toBe('15');
  });

  it('resolves a legacy glyph passed as source, and falls back to apps for an unknown one', () => {
    const known = render(<Icon source="🏠" />).container.innerHTML;
    expect(known).toBe(render(<Icon name="home" />).container.innerHTML);
    const unknown = render(<Icon source="🪄" />).container.innerHTML;
    expect(unknown).toBe(render(<Icon name="apps" />).container.innerHTML);
  });

  it('renders supplied artwork as is', () => {
    const { getByTestId } = render(<Icon source={<b data-testid="brand">B</b>} />);
    expect(getByTestId('brand')).toBeTruthy();
  });

  it('passes svg props through, so a caller can size and style it', () => {
    const { container } = render(<Icon name="check" size="100%" data-testid="i" style={{ flexShrink: 0 }} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('100%');
    expect(svg.getAttribute('data-testid')).toBe('i');
    expect(svg.style.flexShrink).toBe('0');
  });
});

describe('iconComponent', () => {
  it('regression: draws a registry entry with no width, height or class, so the slot sizes it', () => {
    const Minimap = iconComponent('minimap');
    const svg = render(<Minimap />).container.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBeNull();
    expect(svg.getAttribute('height')).toBeNull();
    expect(svg.getAttribute('class')).toBeNull();
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
  });
});
