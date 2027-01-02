/**
 * What stands for a place: its own model, by the host's id of it. The models are data, by town (`models/`), named as the product's
 * pages are; a place that holds several pages borrows the model of the one it is best known for (`MODEL_OF_PLACE`). An id nobody
 * built for is an app a person installed: a tile with the app's own icon. A new place is one entry here. Design units, for a lot of
 * scale 1. Pure.
 */

import { IDEA_MODELS, MAKE_MODELS } from './models/ideaAndMake';
import type { BuildingPart } from './models/kit';
import { MEASURE_MODELS } from './models/measure';
import { ACCOUNT_MODELS, REACH_MODELS } from './models/reachAndAccount';
import { RUN_MODELS } from './models/run';

export type { BuildingPart, BuildingTone } from './models/kit';

const MODELS = { ...IDEA_MODELS, ...MAKE_MODELS, ...RUN_MODELS, ...MEASURE_MODELS, ...REACH_MODELS, ...ACCOUNT_MODELS } satisfies Record<string, readonly BuildingPart[]>;

export type BuildingModel = keyof typeof MODELS;
/** An installed app's tile. */
export const APP_MODEL = 'app' satisfies BuildingModel;

/** The places whose id is not their model's name. */
const MODEL_OF_PLACE: Readonly<Record<string, BuildingModel>> = {
    sessions: 'library', media: 'landing',
    team: 'workforce',
    customers: 'support', money: 'finance', people: 'peopleops', investors: 'investor',
    insights: 'overview', 'insights.overview': 'overview', 'insights.delivery': 'delivery', 'insights.ai': 'ai', 'insights.costs': 'costs', 'insights.alerts': 'alerts',
    campaigns: 'growth',
    'account.myWork': 'workspace', 'account.profile': 'profile', 'account.settings': 'settings', 'account.admin': 'reliability',
};

/** The model of a place, by the host's id. */
export function modelOf(place: string | undefined): BuildingModel {
    if (place === undefined) return APP_MODEL;
    if (Object.hasOwn(MODEL_OF_PLACE, place)) return MODEL_OF_PLACE[place]!;
    return Object.hasOwn(MODELS, place) ? place as BuildingModel : APP_MODEL;
}

export const buildingParts = (model: BuildingModel): readonly BuildingPart[] => MODELS[model];

/** A tilted part reaches at most as high as it is long. */
const topOf = ({ y, w, h, d, tilt }: BuildingPart): number => y + (tilt ? Math.max(h, Math.min(w, d) / 2) : h);
const HEIGHTS = Object.fromEntries(Object.entries(MODELS).map(([model, parts]) => [model, Math.max(...parts.map(topOf))])) as Record<BuildingModel, number>;

export const buildingHeight = (model: BuildingModel): number => HEIGHTS[model];
