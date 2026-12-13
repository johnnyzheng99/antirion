'use client';

import { Field, MultiSelect, Select } from '@/components/ui/form';

import type { OperationClass } from '@/features/models/operations';

import {
  type ModelFilterDraft,
  OPERATION_FILTER_OPTIONS,
  PACE_OPTIONS,
  PLACEMENT_OPTIONS,
} from '../model-filter';

type Set = <K extends keyof ModelFilterDraft>(key: K, value: ModelFilterDraft[K]) => void;

/** Narrows tier members or deployments reached through a shared route. */
export function ModelNarrowingFields({
  value,
  set,
}: {
  value: ModelFilterDraft;
  set: Set;
}) {
  return (
    <fieldset className="flex flex-col gap-3 sm:col-span-2">
      <legend className="text-ui font-medium text-fg">Narrow models</legend>
      <p className="-mt-1 text-caption text-muted">
        Optional. Filters by routing labels on each model (placement and pace) and by which endpoints its
        deployments support.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Placement" hint="Cloud is the default when a model has no placement label.">
          <Select
            value={value.placement}
            onChange={(v) => set('placement', v as ModelFilterDraft['placement'])}
            options={PLACEMENT_OPTIONS}
          />
        </Field>
        <Field label="Pace" hint="Standard pace when a model has no ultra or fast label.">
          <Select
            value={value.pace}
            onChange={(v) => set('pace', v as ModelFilterDraft['pace'])}
            options={PACE_OPTIONS}
          />
        </Field>
        <Field
          label="Operations"
          optional
          className="sm:col-span-2"
          hint="The model must support every operation you pick, same as deployment capabilities."
        >
          <MultiSelect
            noun="operation"
            placeholder="Chat, Embeddings, …"
            options={OPERATION_FILTER_OPTIONS}
            value={value.operations}
            onChange={(v) =>
              set(
                'operations',
                v.filter((o): o is OperationClass =>
                  OPERATION_FILTER_OPTIONS.some((x) => x.value === o),
                ),
              )
            }
          />
        </Field>
      </div>
    </fieldset>
  );
}