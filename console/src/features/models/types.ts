import type { DeploymentHealth, DeploymentResource, ModelResource, RouteResource } from '@/lib/api/types';

import { type DeploymentCapabilities, modalityFor, tokenLimit } from './catalog';
import { effectiveOperations, type OperationClass } from './operations';

export type Lifecycle = 'preview' | 'ga' | 'restricted' | 'deprecated';
export const LIFECYCLES: Lifecycle[] = ['ga', 'preview', 'restricted', 'deprecated'];
export const BUILTIN_TIERS = ['frontier', 'advanced', 'balanced', 'basic', 'fast', 'specialized'] as const;

export type Modality =
  | 'chat'
  | 'embeddings'
  | 'rerank'
  | 'image'
  | 'speech'
  | 'transcribe'
  | 'audio_task'
  | 'decisions'
  | 'other';

/** Whether clients see this model on `GET /v1/models` (`visibility` is public or omitted). */
export function modelListedInApi(model: Pick<ModelResource, 'spec'>): boolean {
  return model.spec.visibility !== 'internal';
}

export interface ModelView {
  model: ModelResource;
  name: string;
  displayName: string;
  enabled: boolean;
  lifecycle: Lifecycle;
  tier: string | null;
  /** Routing weight within the tier; omitted in config defaults to 1. */
  tierWeight: number;
  leaves: string[];
  providers: string[];
  upstream: string[];
  aliases: string[];
  /** Primary bucket for filters (from the union of leaf operations). */
  modality: Modality;
  /** Effective operation classes unioned across leaves (gateway routing). */
  operations: OperationClass[];
  /** The smallest context window its leaves state, or null. */
  context: number | null;
}

type Json = unknown;

function isRecord(value: Json): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The deployments a route tree can reach, in tree order: a bare name or a `deployment` node is a
 * leaf, a `route` node is followed into that route, and every other node's children are walked.
 */
export function collectLeaves(
  node: Json,
  routes: Map<string, RouteResource>,
  seen = new Set<string>(),
): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap((n) => collectLeaves(n, routes, seen));
  if (!isRecord(node)) return [];
  if (typeof node.deployment === 'string') return [node.deployment];
  if (typeof node.route === 'string') {
    if (seen.has(node.route)) return [];
    seen.add(node.route);
    const route = routes.get(node.route);
    return route ? collectLeaves(route.spec.tree, routes, seen) : [];
  }
  const out: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'params' || key === 'policies' || key === 'when' || key === 'match') continue;
    if (typeof value === 'object' && value !== null) out.push(...collectLeaves(value, routes, seen));
  }
  return out;
}

/** The fallback chain of a model's tree: the children of its root `fallback` node, in order. */
export function fallbackChain(node: Json): Json[] | null {
  if (!isRecord(node) || node.type !== 'fallback') return null;
  const children: Json = node.children;
  return Array.isArray(children) ? (children as Json[]) : null;
}

export function nodeLabel(node: Json): string {
  if (typeof node === 'string') return node;
  if (isRecord(node)) {
    if (typeof node.deployment === 'string') return node.deployment;
    if (typeof node.route === 'string') return `route ${node.route}`;
    if (typeof node.type === 'string') return node.type;
  }
  return 'node';
}

export function toModelView(
  model: ModelResource,
  deployments: Map<string, DeploymentResource>,
  routes: Map<string, RouteResource>,
  capabilities: Record<string, DeploymentCapabilities | null> = {},
): ModelView {
  const tree = (model.spec.target ?? (model.spec.route ? { route: model.spec.route } : null)) as Json;
  const leaves = [...new Set(collectLeaves(tree, routes))];
  const deps = leaves.map((l) => deployments.get(l)).filter((d): d is DeploymentResource => d !== undefined);
  const operations = [...new Set(leaves.flatMap((l) => effectiveOperations(capabilities[l]?.capabilities, deployments.get(l)?.spec.model)))];
  return {
    model,
    name: model.name,
    displayName: model.spec.display_name ?? model.name,
    enabled: model.spec.enabled !== false,
    lifecycle: model.spec.lifecycle?.state ?? 'ga',
    tier: model.spec.tier ?? null,
    tierWeight: effectiveTierWeight(model.spec),
    leaves,
    providers: [...new Set(deps.map((d) => d.spec.provider))],
    upstream: [...new Set(deps.map((d) => d.spec.model))],
    aliases: Object.keys(model.spec.aliases ?? {}),
    modality: modalityOf(operations),
    operations,
    context: smallest(leaves.map((l) => tokenLimit(capabilities[l]?.capabilities, 'context_window'))),
  };
}

function smallest(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length > 0 ? Math.min(...known) : null;
}

export function lifecycleTone(state: Lifecycle): 'success' | 'info' | 'warn' | 'neutral' {
  switch (state) {
    case 'ga':
      return 'success';
    case 'preview':
      return 'info';
    case 'restricted':
      return 'warn';
    case 'deprecated':
      return 'neutral';
  }
}

/** Modalities with their own filter chip (everything else rolls into Other). */
export const FEATURED_MODALITIES: Modality[] = [
  'chat',
  'embeddings',
  'rerank',
  'image',
  'speech',
  'transcribe',
  'audio_task',
  'decisions',
];

/** The modality filter one operation class maps to. */
export function operationFilterModality(op: OperationClass): Modality {
  switch (op) {
    case 'generate':
    case 'vision':
      return 'chat';
    case 'embed':
      return 'embeddings';
    case 'rerank':
      return 'rerank';
    case 'image_generate':
      return 'image';
    case 'speech':
      return 'speech';
    case 'transcribe':
      return 'transcribe';
    case 'audio_task':
      return 'audio_task';
    case 'decide':
    case 'systemone':
      return 'decisions';
    default:
      return 'other';
  }
}

/** Primary modality badge from the union of leaf operations (first match in priority order). */
export function modalityOf(operations: string[] | undefined): Modality {
  if (!operations || operations.length === 0) return 'other';
  const ops = operations as OperationClass[];
  if (ops.includes('generate')) return 'chat';
  if (ops.includes('embed')) return 'embeddings';
  if (ops.includes('rerank')) return 'rerank';
  if (ops.includes('image_generate')) return 'image';
  if (ops.includes('transcribe')) return 'transcribe';
  if (ops.includes('speech')) return 'speech';
  if (ops.includes('audio_task')) return 'audio_task';
  if (ops.includes('decide') || ops.includes('systemone')) return 'decisions';
  return 'other';
}

/** Whether a model matches a modality filter from its operation union. */
export function modalityMatchesFilter(operations: OperationClass[], modality: Modality): boolean {
  if (operations.length === 0) return modality === 'other';
  const tags = new Set(operations.map(operationFilterModality));
  if (modality === 'other') {
    return ![...tags].some((t) => FEATURED_MODALITIES.includes(t));
  }
  return tags.has(modality);
}

/** One rate of a price object (`input`, `output`, `cache_read`…), as the decimal string the API sends. */
export function rate(price: Record<string, unknown> | null | undefined, field: string): string | null {
  const value = price?.[field];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}

/** The deployment a health entry describes; the gateway names the field `deployment`, the contract `name`. */
export function healthName(entry: DeploymentHealth): string {
  const raw = entry as DeploymentHealth & { deployment?: string };
  return raw.deployment ?? raw.name;
}

/** What an operator reads first about a model: whether apps can use it, and how. */
export type ModelStatus = 'available' | 'preview' | 'restricted' | 'deprecated' | 'off';

export function statusOf(view: Pick<ModelView, 'enabled' | 'lifecycle'>): ModelStatus {
  if (!view.enabled) return 'off';
  return view.lifecycle === 'ga' ? 'available' : view.lifecycle;
}

export const STATUS_LABEL: Record<ModelStatus, string> = {
  available: 'Available',
  preview: 'Preview',
  restricted: 'Restricted',
  deprecated: 'Deprecated',
  off: 'Off',
};

export const STATUS_TONE: Record<ModelStatus, 'success' | 'info' | 'warn' | 'neutral' | 'error'> = {
  available: 'success',
  preview: 'info',
  restricted: 'warn',
  deprecated: 'neutral',
  off: 'error',
};

/** The tier weight used for routing when `tier_weight` is omitted from the model spec. */
export function effectiveTierWeight(spec: { tier_weight?: number | null }): number {
  const w = spec.tier_weight;
  return typeof w === 'number' && Number.isFinite(w) ? w : 1;
}

/** "balanced" → "Balanced"; custom tier names keep their spelling after the first letter. */
export function tierLabel(tier: string): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1).replace(/[_-]/g, ' ');
}

/** Tier badge on the model list, e.g. "Balanced [4]". */
export function tierBadgeLabel(tier: string, weight: number): string {
  return `${tierLabel(tier)} [${weight}]`;
}

/** Models/Routing tab order: exact names first, then narrower wildcards, catch-all `*` last (matches resolve). */
export function compareModelsRoutingTab(a: Pick<ModelView, 'name'>, b: Pick<ModelView, 'name'>): number {
  const rank = (name: string) => {
    if (name === '*') return 2;
    if (name.includes('*')) return 1;
    return 0;
  };
  const ra = rank(a.name);
  const rb = rank(b.name);
  if (ra !== rb) return ra - rb;
  return a.name.localeCompare(b.name);
}
