import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AutoModeChip } from './AutoModeChip';
import { DEFAULT_COMPOSER_LABELS } from './labels';

describe('AutoModeChip', () => {
  it('renders nothing where the surface has no Auto switch', () => {
    expect(renderToStaticMarkup(<AutoModeChip labels={DEFAULT_COMPOSER_LABELS} />)).toBe('');
  });

  it('is a pressed pill while Auto is on, with the turn-off hint', () => {
    const html = renderToStaticMarkup(<AutoModeChip labels={DEFAULT_COMPOSER_LABELS} autoMode={{ enabled: true, onChange: vi.fn() }} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('bf-cmp-autochip');
    expect(html).toContain('Click to turn off');
  });

  it('is unpressed while Auto is off, with the turn-on hint', () => {
    const html = renderToStaticMarkup(<AutoModeChip labels={DEFAULT_COMPOSER_LABELS} autoMode={{ enabled: false, onChange: vi.fn() }} />);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('Click to approve them automatically');
  });

  it('a press asks onChange for the opposite state', () => {
    const onChange = vi.fn();
    const el = AutoModeChip({ labels: DEFAULT_COMPOSER_LABELS, autoMode: { enabled: false, onChange } }) as { props: { onClick: () => void } };
    el.props.onClick();
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
