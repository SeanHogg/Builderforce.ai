import { flowPickFields, servedModelsOf } from '@seanhogg/builderforce-brain-embedded';

/** The model fields an Agent Flow child's run takes (`flowPickFields`): the owner's pick unless its role's plan replaces it. */
export type ChildPick = ReturnType<typeof flowPickFields>;

/** The canvas turn options for those fields. */
export function childModelFields(pick: ChildPick): { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool'; excludeModels?: string[] } {
  return {
    ...(pick.model ? { model: pick.model, modelStrict: pick.modelStrict === true } : {}),
    ...(pick.routingMode ? { routingMode: pick.routingMode } : {}),
    ...(pick.excludeModels?.length ? { excludeModels: pick.excludeModels } : {}),
  };
}

/** The run key of the n-th Agent Flow child of an owner run. */
export const childRunKey = (ownerKey: string, n: number): string => `${ownerKey}:child:${n}`;

/** The models that served a child's run: what a later reviewer must not run on. */
export const childServedModels = (key: string): string[] => servedModelsOf(key);
