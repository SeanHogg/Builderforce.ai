/** What a person sees of a model no local engine loads: the error sentence, the locked row and the role select. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatErrorAction, planAgentFlow, type AgentFlowPolicy, type ModelItem } from '@seanhogg/builderforce-brain-embedded';
import { ChatErrorBanner, DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';
import { DEFAULT_LOCAL_MODEL_LABELS } from './localModels/labels';
import { ModelOption } from './promptOptions/ModelGroupList';
import { RolesSection } from './promptOptions/RolesSection';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './promptOptions/types';
import { ErrorRow } from './timeline/StepRows';
import { timelineLabelsFrom } from './timelineCatalog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REASON = DEFAULT_LOCAL_MODEL_LABELS.localReasonArchitecture;
const RAW = 'architecture_unsupported: Model bot is a llama model.';
const LOCKED: ModelItem = {
  key: 'model:tenant_model:old', label: 'Old bot', detail: REASON, category: 'configured', unavailable: true,
  selection: { mode: 'model', model: 'tenant_model:old' },
};
const OPEN: ModelItem = { key: 'model:tenant_model:bot', label: 'Bot', detail: 'tenant_model:bot', category: 'configured', selection: { mode: 'model', model: 'tenant_model:bot' } };

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});
function mount(node: ReactElement): HTMLElement {
  const el = document.body.appendChild(document.createElement('div'));
  act(() => {
    root = createRoot(el);
    root.render(node);
  });
  return el;
}

describe('the error sentence', () => {
  it("regression: the banner says the model list's own sentence, never the code", () => {
    const el = mount(<ChatErrorBanner error={RAW} action={chatErrorAction(RAW)} onDismiss={() => {}} />);
    expect(DEFAULT_CHAT_ERROR_LABELS.localReasonArchitecture).toBe(REASON);
    expect(el.textContent).toContain(REASON);
    expect(el.textContent).not.toContain('architecture_unsupported');
  });

  it("regression: the transcript's saved row says the host's localized sentence", () => {
    const labels = timelineLabelsFrom((key) => (key === 'chatError.localReasonArchitecture' ? 'Nicht unterstützt.' : undefined));
    const el = mount(<ul><ErrorRow node={{ key: 'e', kind: 'error', ts: 0, order: 0, label: 'agent.run', message: RAW }} labels={labels} /></ul>);
    expect(el.textContent).toContain('Nicht unterstützt.');
    expect(el.textContent).not.toContain('architecture_unsupported');
  });
});

describe('the locked row', () => {
  it('regression: the keyboard reaches it and it is not picked', () => {
    const onPick = vi.fn();
    const button = mount(<ModelOption item={LOCKED} active={false} labels={DEFAULT_PROMPT_OPTIONS_LABELS} onPick={onPick} />).querySelector('button')!;
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    act(() => button.click());
    expect(onPick).not.toHaveBeenCalled();
  });

  it('regression: the stylesheet dims the name, never the row or its reason', () => {
    const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');
    const dimmed = [...css.matchAll(/([^{}]*\.bf-pmenu__option\.is-locked[^{}]*)\{([^}]*)\}/g)].filter(([, , body]) => body!.includes('opacity'));
    expect(dimmed).toHaveLength(1);
    const selectors = dimmed[0]![1]!.replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    expect(selectors).toEqual(['.bf-pmenu__option.is-locked .bf-pmenu__optName', '.bf-pmenu__option.is-locked .bf-pmenu__optTag']);
  });
});

it("regression: a role's model select shows why a model cannot be picked", () => {
  const policy: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'builderforce' };
  const el = mount(
    <RolesSection labels={DEFAULT_PROMPT_OPTIONS_LABELS} policy={policy} plan={planAgentFlow([], policy, 'paid')} installed={[]} items={[LOCKED, OPEN]}
      identity={{ product: 'pro', canChoose: true }} tier="paid" commit={() => {}} />,
  );
  const option = (key: string) => el.querySelector<HTMLOptionElement>(`option[value="${key}"]`)!;
  expect(option(LOCKED.key).textContent).toBe(`Old bot · ${REASON}`);
  expect(option(LOCKED.key).disabled).toBe(true);
  expect(option(OPEN.key).textContent).toBe('Bot');
  expect(option(OPEN.key).disabled).toBe(false);
});
