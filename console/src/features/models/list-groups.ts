import type { ProviderResource } from '@/lib/api/types';

import {
  labelForBaseUrlGroupKey,
  providerBaseUrlGroupKey,
  type ProviderTypeDefaults,
} from '@/features/providers/server-group';

import type { ModelView } from './types';

/** List section key: base URL without port (all leaves’ providers), or merged keys. */
export function modelListGroupKey(
  view: ModelView,
  providers: Map<string, ProviderResource>,
  defaults: ProviderTypeDefaults,
): string {
  const keys = [
    ...new Set(
      view.providers
        .map((name) => providers.get(name))
        .filter((p): p is ProviderResource => p !== undefined)
        .map((p) => providerBaseUrlGroupKey(p, defaults)),
    ),
  ];
  if (keys.length === 0) return 'none';
  if (keys.length === 1) return keys[0]!;
  return keys.sort((a, b) => a.localeCompare(b)).join(' + ');
}

export function modelListGroupLabel(
  groupKey: string,
  providerList: ProviderResource[],
  defaults: ProviderTypeDefaults,
): string {
  return labelForBaseUrlGroupKey(groupKey, providerList, defaults);
}

/** Stable sort for the left-hand list: base URL group, then model name. */
export function sortModelsForList(
  views: ModelView[],
  providers: Map<string, ProviderResource>,
  defaults: ProviderTypeDefaults,
): ModelView[] {
  return [...views].sort((a, b) => {
    const g = modelListGroupKey(a, providers, defaults).localeCompare(modelListGroupKey(b, providers, defaults));
    return g !== 0 ? g : a.name.localeCompare(b.name);
  });
}