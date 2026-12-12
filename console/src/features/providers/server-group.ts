import type { ProviderResource, ProviderType } from '@/lib/api/types';
import { providerTypeLabel } from '@/lib/providers';

export type ProviderTypeDefaults = Map<string, string | null | undefined>;

export function typeDefaultBaseUrls(types: ProviderType[] | null | undefined): ProviderTypeDefaults {
  return new Map((types ?? []).map((t) => [t.type, t.default_base_url]));
}

/** `https://host:11434/v1` → `https://host` (port stripped, host lowercased). */
export function baseUrlWithoutPort(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.hostname.toLowerCase()}`;
  } catch {
    return raw.trim().replace(/\/$/, '');
  }
}

export function effectiveProviderBaseUrl(p: ProviderResource, defaults: ProviderTypeDefaults): string {
  const custom = p.spec.base_url?.trim();
  if (custom) return custom;
  const def = defaults.get(p.spec.type);
  if (typeof def === 'string' && def.trim()) return def.trim();
  return '';
}

/** Strict bucket: resolved base URL without port, or `unset:<type>` when none is known. */
export function providerBaseUrlGroupKey(p: ProviderResource, defaults: ProviderTypeDefaults): string {
  const raw = effectiveProviderBaseUrl(p, defaults);
  if (!raw) return `unset:${p.spec.type}`;
  return baseUrlWithoutPort(raw);
}

/** Built-in type labels (Add provider / provider list), deduped and sorted. */
export function providerGroupTypeLabels(providers: ProviderResource[]): string[] {
  return [...new Set(providers.map((p) => providerTypeLabel(p.spec.type)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** True when the provider sets `base_url` and it is not the type’s default (normalised, no port). */
export function providerHasCustomBaseUrl(p: ProviderResource, defaults: ProviderTypeDefaults): boolean {
  const custom = p.spec.base_url?.trim();
  if (!custom) return false;
  const def = defaults.get(p.spec.type);
  if (typeof def !== 'string' || !def.trim()) return true;
  return baseUrlWithoutPort(custom) !== baseUrlWithoutPort(def.trim());
}

export function providerGroupTitle(providers: ProviderResource[], defaults: ProviderTypeDefaults): string {
  const types = providerGroupTypeLabels(providers).join(', ');
  const custom = providers.some((p) => providerHasCustomBaseUrl(p, defaults));
  if (!custom) return types;
  const sample = providers.find((p) => p.spec.base_url?.trim()) ?? providers[0];
  if (!sample) return types;
  const host = baseUrlWithoutPort(effectiveProviderBaseUrl(sample, defaults));
  if (!host || host.startsWith('unset:')) return types;
  return `${types} (${host})`;
}

export function providersForBaseUrlGroupKey(
  groupKey: string,
  list: ProviderResource[],
  defaults: ProviderTypeDefaults,
): ProviderResource[] {
  return list.filter((p) => providerBaseUrlGroupKey(p, defaults) === groupKey);
}

export function labelForBaseUrlGroupKey(
  groupKey: string,
  list: ProviderResource[],
  defaults: ProviderTypeDefaults,
): string {
  if (groupKey === 'none') return 'No provider';
  const parts = groupKey.split(' + ');
  return parts
    .map((key) =>
      providerGroupTitle(providersForBaseUrlGroupKey(key, list, defaults), defaults),
    )
    .join(' · ');
}

export function providerGroupTypes(providers: ProviderResource[]): string[] {
  return [...new Set(providers.map((p) => p.spec.type))];
}

export function groupProvidersByServer(
  list: ProviderResource[],
  defaults: ProviderTypeDefaults,
): { key: string; label: string; types: string[]; items: ProviderResource[] }[] {
  const map = new Map<string, ProviderResource[]>();
  for (const p of list) {
    const key = providerBaseUrlGroupKey(p, defaults);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(p);
  }
  return [...map.entries()]
    .map(([key, items]) => {
      const sorted = items.slice().sort((a, b) => a.name.localeCompare(b.name));
      return {
        key,
        label: providerGroupTitle(sorted, defaults),
        types: providerGroupTypes(sorted),
        items: sorted,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** @deprecated use {@link providerBaseUrlGroupKey} */
export function providerServerGroupKey(p: ProviderResource, defaults: ProviderTypeDefaults = new Map()): string {
  return providerBaseUrlGroupKey(p, defaults);
}

export function providerServerGroupLabel(
  groupKey: string,
  list: ProviderResource[],
  defaults: ProviderTypeDefaults,
): string {
  return labelForBaseUrlGroupKey(groupKey, list, defaults);
}