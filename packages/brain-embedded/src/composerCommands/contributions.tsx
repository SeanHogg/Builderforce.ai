'use client';

/**
 * Composer command contributions — the web's registration seam for `/` commands.
 *
 * A page (the Studio workspace, a canvas) that can run `/launch`, `/starter-kit`… declares them while it is
 * mounted with `useRegisterComposerCommands({ executors, environments })`; the composer's in-page host reads
 * `useComposerCommandContributions()` to build its registry and run what was typed. Modeled on
 * `BrainActionsContext`, INCLUDING its stable-registrar split: a registrant subscribes to the `register`
 * callback (stable for the provider's life), never to the read value, so registering can never re-render the
 * registrant (the 2026-08-22 infinite re-render that froze every navigation).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ComposerCommandGoneError, type ComposerCommandExecutor } from './dispatch';
import type { ComposerCommandChoice } from './types';

export interface ComposerCommandContribution {
  /** By command id. A later registration of the same id wins. */
  executors: Readonly<Record<string, ComposerCommandExecutor>>;
  /** `/launch`'s environment choices this registrant knows. */
  environments?: readonly ComposerCommandChoice[];
  /** The agents `/assign` can give a job here, by name. Given only by a page with a session: without it there is no `/assign`. */
  agents?: readonly ComposerCommandChoice[];
  /**
   * Why a command this page would otherwise run CANNOT run right now, by command id, in the person's language (a viewer
   * who may not edit, an app with no code workspace). The registrant knows the situation, so it words the reason; a
   * command that has an executor from any registrant ignores it. A registrant with nothing to run may contribute only this.
   */
  unavailable?: Readonly<Record<string, string>>;
  /** Of those, the ids that cannot run only until their choices have been read: a line for one waits (`heldCommand`). */
  settling?: readonly string[];
}

export interface ComposerCommandContributions {
  executors: Readonly<Record<string, ComposerCommandExecutor>>;
  environments: readonly ComposerCommandChoice[];
  /** Absent when no registrant has a session to assign agents to. */
  agents?: readonly ComposerCommandChoice[];
  /** The registrants' reasons, merged (a later registration of the same id wins). */
  unavailable: Readonly<Record<string, string>>;
  /** Absent when nothing is still being read. */
  settling?: readonly string[];
}

const EMPTY: ComposerCommandContributions = { executors: {}, environments: [], unavailable: {} };

type Registrar = (contribution: ComposerCommandContribution) => () => void;

const ContributionsContext = createContext<ComposerCommandContributions>(EMPTY);
/** The REGISTRATION seam, separate from the read seam above (see the file header). Stable for the provider's lifetime. */
const RegistrarContext = createContext<Registrar | null>(null);

interface Entry {
  contribution: ComposerCommandContribution;
  /** Identity of the registration: an unmounting owner removes only its own. */
  token: symbol;
}

export function ComposerCommandsProvider({ children }: { children: ReactNode }) {
  const entries = useRef<Entry[]>([]);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const register = useCallback<Registrar>((contribution) => {
    const token = Symbol('composer-command-registration');
    entries.current = [...entries.current, { contribution, token }];
    bump();
    return () => {
      entries.current = entries.current.filter((entry) => entry.token !== token);
      bump();
    };
  }, [bump]);

  const value = useMemo<ComposerCommandContributions>(() => {
    // Registration order: a later registration of the same id wins.
    const executors: Record<string, ComposerCommandExecutor> = {};
    const environments = new Map<string, ComposerCommandChoice>();
    const unavailable: Record<string, string> = {};
    const settling = new Set<string>();
    let agents: ComposerCommandContribution['agents'];
    for (const { contribution } of entries.current) {
      if (contribution.agents) agents = contribution.agents;
      Object.assign(executors, contribution.executors);
      Object.assign(unavailable, contribution.unavailable);
      for (const id of contribution.settling ?? []) settling.add(id);
      for (const choice of contribution.environments ?? []) environments.set(choice.value, choice);
    }
    return { executors, environments: [...environments.values()], unavailable, ...(agents ? { agents } : {}), ...(settling.size > 0 ? { settling: [...settling] } : {}) };
    // `version` is the intentional recompute trigger; the ref itself is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  return (
    <RegistrarContext.Provider value={register}>
      <ContributionsContext.Provider value={value}>{children}</ContributionsContext.Provider>
    </RegistrarContext.Provider>
  );
}

/** What every mounted registrant contributed. Outside a provider: nothing. */
export function useComposerCommandContributions(): ComposerCommandContributions {
  return useContext(ContributionsContext);
}

/** The ids a contribution declares (and its reasons): the registration key (handlers are read through a ref, so identity churn is free). */
const signatureOf = (contribution: ComposerCommandContribution): string =>
  JSON.stringify([
    Object.keys(contribution.executors).sort(),
    (contribution.environments ?? []).map((choice) => [choice.value, choice.label ?? null]),
    Object.entries(contribution.unavailable ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    contribution.agents?.map((choice) => [choice.value, choice.label ?? null, !!choice.hidden]) ?? null,
    [...(contribution.settling ?? [])].sort(),
  ]);

/**
 * Register commands for as long as the calling component is mounted. `null` registers nothing (a page that cannot
 * run them yet). The object need not be referentially stable: registration is keyed on the declared ids and
 * environments, and the executors are reached through a ref at call time. No provider ⇒ a no-op.
 */
export function useRegisterComposerCommands(contribution: ComposerCommandContribution | null): void {
  const register = useContext(RegistrarContext);
  const latest = useRef(contribution);
  useEffect(() => { latest.current = contribution; }, [contribution]);

  const signature = contribution ? signatureOf(contribution) : null;

  useEffect(() => {
    if (!register || signature === null) return;
    const first = latest.current;
    if (!first) return;
    // Executors read through the ref: the closures of the newest render run, whichever registered.
    const executors: Record<string, ComposerCommandExecutor> = {};
    for (const id of Object.keys(first.executors)) {
      executors[id] = (args, context) => {
        const run = latest.current?.executors[id];
        // Typed, not worded: the dispatch answers it in the host's language (`ComposerCommandGoneError`).
        if (!run) return Promise.reject(new ComposerCommandGoneError(id));
        return context ? run(args, context) : run(args);
      };
    }
    return register({
      executors,
      ...(first.environments ? { environments: first.environments } : {}),
      ...(first.agents ? { agents: first.agents } : {}),
      ...(first.unavailable ? { unavailable: first.unavailable } : {}),
      ...(first.settling ? { settling: first.settling } : {}),
    });
  }, [register, signature]);
}
