import type { FlowChildPick } from '@seanhogg/builderforce-brain-embedded';

/** The model fields an Agent Flow child's run takes (`createOwnerFlowState().pickFor`): the owner's pick unless its role's plan replaces it. */
export type ChildPick = FlowChildPick;

/** The canvas turn options for those fields, the reviewer's binding exclusion and its served-model callback included. */
export function childModelFields(pick: ChildPick): {
  model?: string;
  modelStrict?: boolean;
  routingMode?: 'auto' | 'byo_pool';
  excludeModels?: string[];
  excludeModelsBinding?: boolean;
  onExcludedModelServed?: (model: string) => void;
} {
  return {
    ...(pick.model ? { model: pick.model, modelStrict: pick.modelStrict === true } : {}),
    ...(pick.routingMode ? { routingMode: pick.routingMode } : {}),
    ...(pick.excludeModels?.length ? { excludeModels: pick.excludeModels } : {}),
    ...(pick.excludeModelsBinding ? { excludeModelsBinding: true } : {}),
    ...(pick.onExcludedModelServed ? { onExcludedModelServed: pick.onExcludedModelServed } : {}),
  };
}

/** The run key of the n-th Agent Flow child of an owner run. */
export const childRunKey = (ownerKey: string, n: number): string => `${ownerKey}:child:${n}`;
