import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToolConfirmBar } from './ToolConfirmBar';

const req = { name: 'run_command', args: { command: 'git reset --hard' } };
const noop = vi.fn();

describe('ToolConfirmBar note', () => {
  it('regression: a given note shows as one line under the preview', () => {
    const html = renderToStaticMarkup(<ToolConfirmBar req={req} note="Auto is on, but this is destructive." onApprove={noop} onDeny={noop} />);
    expect(html).toContain('bf-confirm__note');
    expect(html).toContain('role="note"');
    expect(html).toContain('Auto is on, but this is destructive.');
  });

  it('regression: no note, no note line', () => {
    const html = renderToStaticMarkup(<ToolConfirmBar req={req} onApprove={noop} onDeny={noop} />);
    expect(html).not.toContain('bf-confirm__note');
  });
});
