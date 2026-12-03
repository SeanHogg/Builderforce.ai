import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatErrorBanner, DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';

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

  it('renders nothing without an error', () => {
    expect(renderToStaticMarkup(<ChatErrorBanner onDismiss={onDismiss} error="" action={{ kind: 'model_lacks_tools' }} />)).toBe('');
  });
});
