import type { DeploymentResource, ModelResource } from '@/lib/api/types';
import type { ProviderModel } from '@/features/providers/api';
import type { TokenUnit } from '@/lib/format';

import { fromPerMillion, toPerMillion } from './catalog';
import {
  deploymentCapabilitiesFrom,
  deploymentNameFor,
  modelNameFor,
  toModelSpec,
  type AddModelValues,
} from './form';
import { addModel } from './store';

export interface AddManyRow {
  upstream: string;
  name: string;
  existingDeployment: string | null;
  createsDeployment: string | null;
  skipReason: string | null;
}

export function dedupeUpstreams(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function catalogPricesForUpstream(
  upstream: string,
  items: ProviderModel[] | undefined,
  unit: TokenUnit,
): { input: string; output: string; cacheRead: string | null } | null {
  const m = items?.find((x) => x.id === upstream);
  if (!m?.price) return null;
  return {
    input: fromPerMillion(m.price.input, unit),
    output: fromPerMillion(m.price.output, unit),
    cacheRead: m.price.cache_read,
  };
}

/** What each selected upstream id will create or reuse. */
export function planAddManyRows(
  provider: string,
  upstreams: string[],
  deployments: DeploymentResource[],
  models: ModelResource[],
): AddManyRow[] {
  const names = new Set(models.map((m) => m.name));
  return dedupeUpstreams(upstreams).map((upstream) => {
    const name = modelNameFor(provider, upstream);
    if (!name)
      return {
        upstream,
        name: '',
        existingDeployment: null,
        createsDeployment: null,
        skipReason: 'Could not derive a gateway name',
      };
    if (names.has(name))
      return {
        upstream,
        name,
        existingDeployment: null,
        createsDeployment: null,
        skipReason: 'Model name already exists',
      };
    const reuse = deployments.find((d) => d.spec.provider === provider && d.spec.model === upstream);
    return {
      upstream,
      name,
      existingDeployment: reuse?.name ?? null,
      createsDeployment: reuse ? null : deploymentNameFor(provider, upstream),
      skipReason: null,
    };
  });
}

export interface AddManyResult {
  added: string[];
  skipped: { upstream: string; reason: string }[];
  failed: { upstream: string; error: unknown }[];
}

export async function addManyModels(input: {
  values: AddModelValues;
  upstreams: string[];
  catalogItems: ProviderModel[] | undefined;
  deployments: DeploymentResource[];
  models: ModelResource[];
  unit: TokenUnit;
  onProgress?: (done: number, total: number) => void;
}): Promise<AddManyResult> {
  const { values, catalogItems, deployments, models, unit } = input;
  const spec = toModelSpec(values);
  const rows = planAddManyRows(values.provider, input.upstreams, deployments, models);
  const toRun = rows.filter((r) => !r.skipReason);
  const skipped = rows
    .filter((r): r is AddManyRow & { skipReason: string } => r.skipReason !== null)
    .map((r) => ({ upstream: r.upstream, reason: r.skipReason }));

  const added: string[] = [];
  const failed: { upstream: string; error: unknown }[] = [];
  let done = 0;

  for (const row of toRun) {
    try {
      const catalog = catalogPricesForUpstream(row.upstream, catalogItems, unit);
      const price =
        catalog && catalog.input && catalog.output
          ? {
              input: toPerMillion(catalog.input, unit),
              output: toPerMillion(catalog.output, unit),
              ...(catalog.cacheRead ? { cache_read: catalog.cacheRead } : {}),
            }
          : undefined;
      await addModel({
        name: row.name,
        spec,
        existingDeployment: row.existingDeployment,
        deployment:
          row.existingDeployment === null
            ? {
                name: row.createsDeployment ?? deploymentNameFor(values.provider, row.upstream),
                provider: values.provider,
                model: row.upstream,
                ...(price ? { price } : {}),
                ...(deploymentCapabilitiesFrom(values)
                  ? { capabilities: deploymentCapabilitiesFrom(values) }
                  : {}),
              }
            : null,
      });
      added.push(row.name);
    } catch (error) {
      failed.push({ upstream: row.upstream, error });
    }
    done += 1;
    input.onProgress?.(done, toRun.length);
  }

  return { added, skipped, failed };
}