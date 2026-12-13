/** Canonical routing labels on models (`labels`), used by tier `model_filter`. */

import type { PaceFilter, PlacementFilter } from '@/features/routing/model-filter';

const ROUTING_LABELS = new Set(['local', 'ultra', 'fast', 'fastest', 'faster', 'normal', 'standard']);

export function routingPlacementFromLabels(labels: string[]): PlacementFilter {
  return labels.includes('local') ? 'local' : '';
}

export function routingPaceFromLabels(labels: string[]): PaceFilter {
  if (labels.includes('ultra') || labels.includes('fastest')) return 'ultra';
  if (labels.includes('fast') || labels.includes('faster')) return 'fast';
  return '';
}

/** Writes placement and pace into a label list, replacing any previous routing labels. */
export function applyRoutingProfileLabels(
  labels: string[],
  placement: PlacementFilter,
  pace: PaceFilter,
): string[] {
  const rest = labels.filter((l) => !ROUTING_LABELS.has(l));
  if (placement === 'local') rest.push('local');
  if (pace === 'ultra') rest.push('ultra');
  else if (pace === 'fast') rest.push('fast');
  return [...new Set(rest)];
}