import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatErrorBanner, DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const labels = DEFAULT_CHAT_ERROR_LABELS;
const onDismiss = () => undefined;
/** The label as it appears in markup (React escapes the apostrophe). */
const asMarkup = (text: string): string => renderToStaticMarkup(<>{text}</>);

describe('ChatErrorBanner model_lacks_tools', () => {
  it('words the refusal and offers "Pick a model" when the host can open the picker', () => {
    const html = renderToStaticMarkup(
      <ChatErrorBanner onDismiss={onDismiss} error="tools_unsupported" action={{ kind: 'model_lacks_tools' }} onPickModel={() => undefined} />,
    );
    expect(html).toContain(asMarkup(labels.modelLacksTools));
    expect(html).toContain(`>${labels.pickModel}</button>`);
    expect(html).not.toContain('tools_unsupported');
  });

  it('offers only the remedies the host has a handler for', () => {
    const html = renderToStaticMarkup(<ChatErrorBanner onDismiss={onDismiss} error="tools_unsupported" action={{ kind: 'model_lacks_tools' }} />);
    expect(html).toContain(asMarkup(labels.modelLacksTools));
    expect(html).not.toContain(`>${labels.pickModel}</button>`);
  });

  it('regression: in a narrow chat the words keep a readable width and the buttons wrap below them', () => {
    const html = renderToStaticMarkup(<ChatErrorBanner onDismiss={onDismiss} error="tools_unsupported" action={{ kind: 'model_lacks_tools' }} />);
    expect(html).toContain('flex-wrap:wrap');
    expect(html).toContain('flex:1 1 12rem');
  });

  it('renders nothing without an error', () => {
    expect(renderToStaticMarkup(<ChatErrorBanner onDismiss={onDismiss} error="" action={{ kind: 'model_lacks_tools' }} />)).toBe('');
  });
});

describe('ChatErrorBanner local_engine_failed', () => {
  it.each([
    ['gpu_lost', 'gpuLost', 'the GPU device was lost (driver reset); restart the editor to use it again'],
    ['bfi_unsupported_type', 'modelFormatUnsupported', 'tensor blk.0.attn_q.weight has type IQ2_XXS'],
  ] as const)('regression: words %s for the reader, in the host language when the host has one', (code, label, detail) => {
    const banner = (localized?: string) =>
      renderToStaticMarkup(
        <ChatErrorBanner
          onDismiss={onDismiss}
          error={`${code}: ${detail}`}
          action={{ kind: 'local_engine_failed', engineCode: code }}
          {...(localized ? { labels: { [label]: localized } } : {})}
        />,
      );
    expect(banner()).toContain(asMarkup(labels[label]));
    expect(banner()).not.toContain(code);
    expect(banner('Localized reason')).toContain('Localized reason');
  });
});

describe('ChatErrorBanner failover_off (PRD 51 D3)', () => {
  it('regression: words the remedy and offers the model menu twice (failover control, choose model)', () => {
    const html = renderToStaticMarkup(
      <ChatErrorBanner onDismiss={onDismiss} error="Rate limit exceeded" action={{ kind: 'failover_off' }} onPickModel={() => undefined} />,
    );
    expect(html).toContain(asMarkup(labels.failoverOff));
    expect(html).toContain(`>${labels.failoverSettings}</button>`);
    expect(html).toContain(`>${labels.chooseAnotherModel}</button>`);
    expect(html).not.toContain('Rate limit exceeded');
  });

  it('regression: "Failover settings" asks for the failover section; "Choose model" asks for the plain model menu', () => {
    const onPickModel = vi.fn();
    const el = document.createElement('div');
    document.body.appendChild(el);
    let root!: Root;
    act(() => { root = createRoot(el); root.render(<ChatErrorBanner onDismiss={onDismiss} error="x" action={{ kind: 'failover_off' }} onPickModel={onPickModel} />); });
    const buttons = [...el.querySelectorAll('button')];
    act(() => { buttons.find((b) => b.textContent === labels.failoverSettings)!.click(); });
    expect(onPickModel).toHaveBeenLastCalledWith('failover');
    act(() => { buttons.find((b) => b.textContent === labels.chooseAnotherModel)!.click(); });
    // A click event is never mistaken for a section.
    expect(onPickModel).toHaveBeenLastCalledWith();
    act(() => root.unmount());
    el.remove();
  });

  it('offers no remedy button without a model-menu handler', () => {
    const html = renderToStaticMarkup(<ChatErrorBanner onDismiss={onDismiss} error="x" action={{ kind: 'failover_off' }} />);
    expect(html).not.toContain(`>${labels.failoverSettings}</button>`);
  });
});
