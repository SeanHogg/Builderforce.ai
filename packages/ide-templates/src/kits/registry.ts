/**
 * The starter-kit part registry — the ONE list of frontends, backends and extras.
 *
 * Hosts build the `/starter-kit` composer command and its `/help` text from
 * {@link listKitOptions}; nothing else lists kits or parts (PRD 31 §W11, Rev 2 item 4:
 * this package is private, so published packages take the entries the host injects).
 */
import type { KitFormFactor, KitPart, KitPartKind } from './types';
import { AGENTS } from './parts/agents';
import { GROWTH_WORKFORCE } from './parts/growthWorkforce';
import { ANGULAR_PART } from './parts/angular';
import { CAPACITOR } from './parts/capacitor';
import { DOTNET_MINIMAL } from './parts/dotnetMinimal';
import { EXPO } from './parts/expo';
import { LARAVEL } from './parts/laravel';
import { NODE_EXPRESS } from './parts/nodeExpress';
import { POSTGRES } from './parts/postgres';
import { PYTHON_FASTAPI } from './parts/pythonFastapi';
import { REACT_VITE } from './parts/reactVite';
import { VUE_VITE } from './parts/vueVite';

const PARTS: readonly KitPart[] = [REACT_VITE, ANGULAR_PART, VUE_VITE, EXPO, CAPACITOR, NODE_EXPRESS, PYTHON_FASTAPI, LARAVEL, DOTNET_MINIMAL, POSTGRES, AGENTS, GROWTH_WORKFORCE];

/** Every part, by canonical id. */
export const KIT_PARTS: Readonly<Record<string, KitPart>> = Object.fromEntries(PARTS.map((part) => [part.id, part]));

/** The kits named first in pickers: the W11 web matrix, then the mobile kits. Any frontend × backend pair whose parts exist is accepted too. */
export const NAMED_KITS: readonly string[] = [
  'react-node', 'angular-node', 'react-laravel', 'react-dotnet', 'react-fastapi', 'vue-node',
  'expo-node', 'expo-php', 'expo-dotnet', 'expo-fastapi', 'capacitor-node',
];

const BY_NAME: ReadonlyMap<string, KitPart> = new Map(
  PARTS.flatMap((part) => [[part.id, part] as const, ...(part.aliases ?? []).map((alias) => [alias, part] as const)]),
);

/** The part a canonical id or alias names, when it is of `kind`. */
export function findKitPart(name: string, kind: KitPartKind): KitPart | undefined {
  const part = BY_NAME.get(name.trim().toLowerCase());
  return part?.kind === kind ? part : undefined;
}

export interface KitPartOption {
  id: string;
  label: string;
  aliases: readonly string[];
  formFactor?: KitFormFactor;
}

export interface KitOptions {
  frontends: KitPartOption[];
  backends: KitPartOption[];
  extras: KitPartOption[];
  namedKits: readonly string[];
}

const optionsOf = (kind: KitPartKind): KitPartOption[] =>
  PARTS.filter((part) => part.kind === kind).map((part) => ({
    id: part.id, label: part.label, aliases: part.aliases ?? [], ...(part.formFactor ? { formFactor: part.formFactor } : {}),
  }));

/** What `/starter-kit` accepts, for the command entry and its `/help` text. */
export function listKitOptions(): KitOptions {
  return { frontends: optionsOf('frontend'), backends: optionsOf('backend'), extras: optionsOf('extra'), namedKits: NAMED_KITS };
}

/** The extras that compose alone as a kit (agent teams), in registry order. */
export function listAgentTeamParts(): KitPartOption[] {
  return PARTS.filter((part) => part.kind === 'extra' && part.standalone).map((part) => ({
    id: part.id, label: part.label, aliases: part.aliases ?? [],
  }));
}

/** One entry of the starter-kit list; `formFactor` is its frontend's. */
export interface StarterKitEntry {
  value: string;
  label: string;
  formFactor?: KitFormFactor;
  /** Present only on standalone agent kits. */
  category?: 'agents';
}

/** One list for interactive pickers and command completion. */
export function listStarterKits(): StarterKitEntry[] {
  const { frontends, backends } = listKitOptions();
  const shortName = (part: KitPartOption) => part.aliases[0] ?? part.id;
  const byId = new Map<string, StarterKitEntry>();
  const add = (value: string, label: string, { formFactor }: KitPartOption) =>
    byId.set(value, { value, label, ...(formFactor ? { formFactor } : {}) });
  for (const frontend of frontends) {
    for (const backend of backends) {
      add(`${shortName(frontend)}-${shortName(backend)}`, `${frontend.label} + ${backend.label}`, frontend);
    }
  }
  for (const frontend of frontends) add(shortName(frontend), frontend.label, frontend);
  const agentKits: StarterKitEntry[] = listAgentTeamParts().map((part) => ({ value: part.id, label: part.label, category: 'agents' }));
  const kits = [...new Set([...NAMED_KITS, ...byId.keys()])].map((value) => byId.get(value) ?? { value, label: value });
  return [...agentKits, ...kits];
}
