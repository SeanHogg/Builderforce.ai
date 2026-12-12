import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown } from './Markdown';
import type { FenceRenderers } from './diagrams/fenceTypes';

const fences: FenceRenderers = {
  mermaid: ({ code }) => <div data-fence="mermaid">{code}</div>,
  chart: ({ code }) => <div data-fence="chart">{code}</div>,
};

describe('<Markdown fences>', () => {
  it('renders the registry component for a matching fence, with the fence body as code', () => {
    const html = renderToStaticMarkup(<Markdown content={'Intro\n\n```mermaid\ngraph TD; A-->B\n```\n'} fences={fences} />);
    expect(html).toContain('data-fence="mermaid"');
    expect(html).toContain('graph TD; A--&gt;B');
    expect(html).not.toContain('bf-md__code');
  });

  it('regression: every other language still renders the normal code block', () => {
    const html = renderToStaticMarkup(<Markdown content={'```ts\nconst a = 1;\n```\n'} fences={fences} />);
    expect(html).toContain('bf-md__code');
    expect(html).not.toContain('data-fence');
  });

  it('regression: without a registry a mermaid fence is a normal code block', () => {
    const html = renderToStaticMarkup(<Markdown content={'```mermaid\ngraph TD\n```\n'} />);
    expect(html).toContain('bf-md__code');
  });

  it('regression: a language named like an Object.prototype member is not a fence', () => {
    const html = renderToStaticMarkup(<Markdown content={'```constructor\nx\n```\n'} fences={fences} />);
    expect(html).toContain('bf-md__code');
  });

  it('routes a fence unregistered in the map to the code block while another matches', () => {
    const html = renderToStaticMarkup(<Markdown content={'```chart\n{}\n```\n\n```json\n{}\n```\n'} fences={fences} />);
    expect(html).toContain('data-fence="chart"');
    expect(html).toContain('bf-md__code');
  });
});
