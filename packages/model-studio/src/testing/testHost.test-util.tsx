/**
 * The ONE test host every Model Studio component test mounts under: a fake client (any method a
 * test did not fake rejects, naming itself), `t` that returns the full dotted key, `en` number
 * formatting, and the UI kit as plain elements with the roles the real primitives expose
 * (a SegmentedControl is a `group` of buttons). Engines refuse unless a test injects them.
 */
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { ModelStudioHostProvider, type ModelStudioHost, type StudioTask } from '../host/ModelStudioHost';
import type { StudioUiKit } from '../host/uiKit';
import type { StudioEngines } from '../host/engines';
import type { ModelStudioClient } from '../client';

export type TestHostOverrides = Partial<Omit<ModelStudioHost, 'client'>> & { client?: Partial<ModelStudioClient> };

/** A client whose un-faked methods reject with their own name, so a missing fake is obvious. */
export function makeFakeClient(fakes: Partial<ModelStudioClient> = {}): ModelStudioClient {
  return new Proxy(fakes as ModelStudioClient, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      if (typeof prop !== 'string' || prop === 'then') return undefined;
      return () => Promise.reject(new Error(`ModelStudioClient.${prop} is not faked in this test.`));
    },
  });
}

const testUi: StudioUiKit = {
  Select: ({ children, ...props }) => <select {...props}>{children}</select>,
  Button: ({ variant: _variant, size: _size, block: _block, loading: _loading, children, ...props }) => <button {...props}>{children}</button>,
  LabelField: ({ label, children }) => <label><span>{label}</span>{children}</label>,
  SegmentedControl: ({ options, value, onChange, ariaLabel }) => (
    <div role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button key={option.value} type="button" data-icon={option.icon} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  ),
  Badge: ({ tone: _tone, dot: _dot, children, ...props }) => <span {...props}>{children}</span>,
  BarChart: ({ data, formatValue, ariaLabel }) => (
    <ul aria-label={ariaLabel}>
      {data.map((datum) => <li key={datum.key}>{`${datum.label}: ${formatValue ? formatValue(datum.value) : datum.value}`}</li>)}
    </ul>
  ),
};

const refusingEngines: StudioEngines = {
  trainingWorker: () => { throw new Error('No training worker in this test.'); },
  mambaMemory: () => Promise.reject(new Error('No Mamba memory engine in this test.')),
  mambaModel: () => Promise.reject(new Error('No Mamba model trainer in this test.')),
  benchmark: () => Promise.reject(new Error('No on-device benchmark in this test.')),
};

/** A working `usePanelTask`: busy while the action runs, the error or success notice after. */
function useTestPanelTask(): StudioTask {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = useCallback(async <T,>(action: () => Promise<T>, messages?: { success?: string | ((value: T) => string | undefined); failure?: string }) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const value = await action();
      const success = typeof messages?.success === 'function' ? messages.success(value) : messages?.success;
      if (success) setNotice(success);
      return value;
    } catch (e) {
      setError(messages?.failure ?? (e instanceof Error ? e.message : String(e)));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  const fail = useCallback((message: string) => setError(message), []);
  const clear = useCallback(() => { setError(null); setNotice(null); }, []);
  return useMemo(() => ({ busy, error, notice, run, fail, clear }), [busy, error, notice, run, fail, clear]);
}

export function makeTestHost(overrides: TestHostOverrides = {}): ModelStudioHost {
  const { client, ...rest } = overrides;
  return {
    t: (key) => key,
    format: {
      number: (value, options) => new Intl.NumberFormat('en', options).format(value),
      dateTime: (value, options) => new Intl.DateTimeFormat('en', options).format(new Date(value)),
    },
    errorText: (error) => (error instanceof Error ? error.message : String(error)),
    files: {
      saveBlob: () => undefined,
      filenameFromResponse: (res, fallback) => /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallback,
    },
    engines: refusingEngines,
    ui: testUi,
    usePanelTask: useTestPanelTask,
    ...rest,
    client: makeFakeClient(client),
  };
}

/** Render `ui` under a {@link makeTestHost} host (or the one given); returns the host alongside the result. */
export function renderWithHost(ui: ReactElement, host: ModelStudioHost = makeTestHost()): RenderResult & { host: ModelStudioHost } {
  return { ...render(<ModelStudioHostProvider host={host}>{ui}</ModelStudioHostProvider>), host };
}
