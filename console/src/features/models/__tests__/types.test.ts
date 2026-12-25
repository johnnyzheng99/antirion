import { describe, expect, it } from 'vitest';

import { compareModelsRoutingTab, effectiveTierWeight, tierBadgeLabel, toModelView } from '../types';
import type { ModelResource } from '@/lib/api/types';

describe('tier badge', () => {
  const meta = { etag: '"1"', generation: 1, created_at: '', updated_at: '', managed_by: 'api' as const };

  it('defaults tier weight to 1 and formats the list badge', () => {
    const m: ModelResource = { name: 'm', spec: { target: 'd', tier: 'balanced' }, metadata: meta };
    const v = toModelView(m, new Map(), new Map());
    expect(v.tierWeight).toBe(1);
    expect(tierBadgeLabel('balanced', 4)).toBe('Balanced [4]');
    expect(effectiveTierWeight({})).toBe(1);
    expect(effectiveTierWeight({ tier_weight: 8 })).toBe(8);
  });
});

describe('compareModelsRoutingTab', () => {
  it('lists exact model names before wildcards and catch-all * last', () => {
    const names = ['*', 'gpt-4o', 'vendor/*', 'balanced'].sort((a, b) =>
      compareModelsRoutingTab({ name: a }, { name: b }),
    );
    expect(names).toEqual(['balanced', 'gpt-4o', 'vendor/*', '*']);
  });
});