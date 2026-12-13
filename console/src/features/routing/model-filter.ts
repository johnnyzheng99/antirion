/** Narrowing tier members and route subtrees (config `model_filter`). */

import { OPERATION_CLASSES, OPERATION_LABEL, type OperationClass } from '@/features/models/operations';
import { isRecord, type Json } from './types';

/** Where inference runs: managed cloud (default) or on your infrastructure. */
export type PlacementFilter = '' | 'cloud' | 'local';

/** Relative speed class on the Model's `labels`. */
export type PaceFilter = '' | 'ultra' | 'fast' | 'standard';

export interface ModelFilterDraft {
  placement: PlacementFilter;
  pace: PaceFilter;
  /** Freeform model `labels`; every one listed must be present. */
  labels: string[];
  operations: OperationClass[];
}

export const PLACEMENT_OPTIONS: { value: PlacementFilter; label: string }[] = [
  { value: '', label: 'Any placement' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'local', label: 'Local' },
];

export const PACE_OPTIONS: { value: PaceFilter; label: string }[] = [
  { value: '', label: 'Any pace' },
  { value: 'ultra', label: 'Ultra-fast' },
  { value: 'fast', label: 'Fast' },
  { value: 'standard', label: 'Standard' },
];

export const OPERATION_FILTER_OPTIONS = OPERATION_CLASSES.map((value) => ({
  value,
  label: OPERATION_LABEL[value],
}));

export function blankModelFilter(): ModelFilterDraft {
  return { placement: '', pace: '', operations: [], labels: [] };
}

export function modelFilterFrom(node: Json): ModelFilterDraft {
  const blank = blankModelFilter();
  if (!isRecord(node) || !isRecord(node.model_filter)) return blank;
  const f = node.model_filter;
  const placement =
    f.placement === 'local' || f.placement === 'cloud' ? f.placement : '';
  const pace =
    f.pace === 'ultra' || f.pace === 'fast' || f.pace === 'standard' ? f.pace : '';
  const operations = Array.isArray(f.operations)
    ? f.operations.filter(
        (o): o is OperationClass =>
          typeof o === 'string' && (OPERATION_CLASSES as readonly string[]).includes(o),
      )
    : [];
  const labels = Array.isArray(f.labels)
    ? [...new Set(f.labels.filter((l): l is string => typeof l === 'string' && /^[a-z0-9][a-z0-9._:-]{0,63}$/.test(l)))]
    : [];
  return { placement, pace, operations, labels };
}

/** Writes `model_filter` when any field is set; otherwise undefined. */
export function modelFilterTo(draft: ModelFilterDraft): Record<string, Json> | undefined {
  const out: Record<string, Json> = {};
  if (draft.placement) out.placement = draft.placement;
  if (draft.pace) out.pace = draft.pace;
  if (draft.operations.length > 0) out.operations = draft.operations;
  if (draft.labels.length > 0) out.labels = draft.labels;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function describeModelFilter(draft: ModelFilterDraft): string {
  const bits: string[] = [];
  if (draft.placement === 'local') bits.push('local');
  else if (draft.placement === 'cloud') bits.push('cloud');
  if (draft.pace === 'ultra') bits.push('ultra-fast');
  else if (draft.pace === 'fast') bits.push('fast');
  else if (draft.pace === 'standard') bits.push('standard pace');
  if (draft.labels.length > 0) bits.push(draft.labels.join(' + '));
  if (draft.operations.length > 0) {
    bits.push(draft.operations.map((o) => OPERATION_LABEL[o]).join(' + '));
  }
  return bits.join(', ');
}