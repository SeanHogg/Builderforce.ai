/**
 * What opens under the Agents tab's "Model" line: every route that could run this chat. The list itself is `ModelChoiceList`;
 * this adds what only the chat's own model has - the on-device store, the failover control, the signed-out ways in, and the
 * inference mode that moves with a pick.
 *
 * The on-device chip carries two kinds of row (a hosted runtime reached from this machine - Kimi Code - is not one: it is the person's own
 * account, listed under BYO with a tooltip that says the model does not run here). Models a runtime on this machine already
 * serves (Ollama, `bfi serve`…) are ordinary rows. Models a PAGE engine can run (WebGPU
 * `bfi`, WebLLM) come from the host's local model store with a state each — download,
 * progress, ready, unsupported — and a downloaded one joins the ordinary rows too, so
 * it is listed under All and named as the model in use once pinned. Picking either kind
 * calls the SAME `onChange` a cloud model does: a pin is a pin, whoever serves it. A pick
 * also moves the inference mode with it (`inferenceModeForModelPick`) — a model picked
 * under Hybrid is only TRIED, so picking one selects Specific, and Auto returns to Hybrid.
 *
 * An on-device model spends nothing and needs no plan, so the store's list is offered
 * even to a viewer the plan does not let pin a catalog model.
 */
import { useMemo } from 'react';
import {
  activeModelKey,
  buildModelItems,
  inferenceModeForModelPick,
  withReadyPageModels,
  type ChatModelOptions,
  type ChatModelSelection,
  type LocalModelStore,
  type ModelIdentityContext,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { ModelChoiceList } from './ModelChoiceList';
import { LocalModelList } from '../localModels/LocalModelList';
import { useLocalModels } from '../localModels/useLocalModels';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import type { PromptOptionsLabels } from './types';
import { FailoverControl, type PromptOptionsFailover } from './FailoverControl';

/** Model wiring for the `/` menu. Omit it on a surface with no model choice. */
export interface PromptOptionsModel {
  signedOutActions?: Partial<Record<'addApiKey' | 'useKimiLogin' | 'useLocalModel' | 'useInstalledAgent' | 'agentsSignIn', () => void>>;
  selection: ChatModelSelection;
  options: ChatModelOptions;
  onChange: (selection: ChatModelSelection) => void;
  /**
   * What the host will actually send while the selection is `auto` — a configured
   * default or a `project_evermind:<id>` pin. Shown as the model in use, because
   * "Auto" alone does not answer the question the user opened the menu to ask.
   */
  effective?: string;
  /**
   * Who is reading: which routing product funds their turns, and whether the gateway
   * would accept a pin from them at all. ONE object rather than a `canChoose` boolean
   * beside it, because the two answers are the same fact — a viewer who may not pin is
   * on the product, and must be told so by name instead of being shown an upstream id
   * next to a list they cannot use. Omitted ⇒ free + no choice (fail closed).
   */
  identity?: ModelIdentityContext;
  /**
   * The host's on-device model store (brain-embedded `createPageEngineSet().store`) —
   * the port through which the menu lists, downloads and removes page-engine models.
   * The menu never learns which host it is in; omit it where no page engine runs.
   */
  localStore?: LocalModelStore;
  /**
   * The viewer's entitlement is not known yet (the host's catalog has not loaded, or
   * could not be read). The menu then offers what needs no entitlement — on-device
   * models — and does NOT claim the plan forbids choosing.
   */
  identityPending?: boolean;
  /**
   * PRD 51 D3: the person's failover preference (auto-select switch + ordered list for a
   * specific pick). Omit it where the host cannot persist the preference.
   */
  failover?: PromptOptionsFailover;
}

/** The failover preference, for a viewer who has one: a paid account that may choose models. */
export function offeredFailover(model: PromptOptionsModel, identity: ModelIdentityContext, tier: ViewerTier): PromptOptionsFailover | undefined {
  return tier === 'paid' && identity.canChoose ? model.failover : undefined;
}

export interface ModelPaneProps {
  model: PromptOptionsModel;
  labels: PromptOptionsLabels;
  identity: ModelIdentityContext;
  /** The mode a pick moves with it (`inferenceModeForModelPick`); omitted where no mode is shown. */
  inferenceMode?: PromptOptionsInferenceMode;
  /** The viewer's account state: decides which rows and controls are offered. */
  tier: ViewerTier;
  /** Close the menu after a pick. */
  onPicked: () => void;
  /** A `failover_off` remedy opened the menu: focus and scroll to the failover control. */
  focusFailover?: boolean;
  /** The failover control took the focus (clears the request). */
  onFailoverFocused?: () => void;
}

export function ModelPane({ model, labels, identity, inferenceMode, tier, onPicked, focusFailover, onFailoverFocused }: ModelPaneProps) {
  const local = useLocalModels(model.localStore);
  // Signed out there is no Builderforce pool, so the shared builder offers no Auto row.
  const signedIn = tier !== 'signedOut';
  const items = useMemo(
    () => buildModelItems(withReadyPageModels(model.options, local.rows), labels, identity, { signedIn }),
    [model.options, local.rows, labels, identity, signedIn],
  );
  const storeKeys = useMemo(() => new Set((local.rows ?? []).map((row) => `model:${row.ref}`)), [local.rows]);
  const activeRef = model.selection.mode === 'model' ? model.selection.model : undefined;

  // The mode moves with the pick (brain-embedded's ONE rule), applied first so the next
  // turn already runs in it.
  const pick = (selection: ChatModelSelection) => {
    if (inferenceMode) {
      const mode = inferenceModeForModelPick(inferenceMode.value, selection, { undecided: !!inferenceMode.needsChoice });
      // A failed mode write leaves the mode as it was — the control still shows it.
      if (mode) void Promise.resolve(inferenceMode.onChange(mode)).catch(() => undefined);
    }
    model.onChange(selection);
    onPicked();
  };

  const failover = offeredFailover(model, identity, tier);
  // The models the person may add to their failover list: a named cloud model, never an on-device ref.
  const failoverCandidates = useMemo(
    () => items.flatMap((item) => (item.selection.mode === 'model' && item.category !== 'local' ? [{ id: item.selection.model, label: item.label }] : [])),
    [items],
  );

  return (
    <>
      {tier === 'signedOut' && (
        <>
          <div className="bf-pmenu__info"><span className="bf-pmenu__desc">{labels.agentsSignedOutHint}</span></div>
          {items.length === 0 && model.signedOutActions && Object.entries(model.signedOutActions).map(([label, action]) => (
            <button key={label} type="button" className="bf-pmenu__item" onClick={action}>
              {labels[label as keyof NonNullable<PromptOptionsModel['signedOutActions']>]}
            </button>
          ))}
        </>
      )}
      <ModelChoiceList
        items={items}
        tier={tier}
        identity={identity}
        identityPending={model.identityPending}
        labels={labels}
        activeKey={activeModelKey(model.selection)}
        {...(model.localStore ? {
          device: {
            keys: storeKeys,
            list: <LocalModelList state={local} labels={labels} {...(activeRef ? { activeRef } : {})} onSelect={(ref) => pick({ mode: 'model', model: ref })} />,
          },
        } : {})}
        onPick={(item) => pick(item.selection)}
      />
      {failover && (
        <FailoverControl
          failover={failover}
          {...(activeRef ? { pickedModel: activeRef } : {})}
          candidates={failoverCandidates}
          {...(focusFailover ? { focus: true } : {})}
          {...(onFailoverFocused ? { onFocused: onFailoverFocused } : {})}
        />
      )}
    </>
  );
}
