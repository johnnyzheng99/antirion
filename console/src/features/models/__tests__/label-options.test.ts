import { describe, expect, it } from 'vitest';

import type { ModelResource } from '@/lib/api/types';

import { collectCatalogLabels } from '../hooks';

const meta = {
  etag: '"1"',
  generation: 1,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  managed_by: 'api',
};

function model(name: string, labels: string[]): ModelResource {
  return {
    name,
    spec: { tier: 'balanced', target: `${name}-dep`, labels },
    metadata: meta,
  } as unknown as ModelResource;
}

describe('collectCatalogLabels', () => {
  it('omits a label when the draft clears it on the only model that had it', () => {
    const items = [model('a', ['typo', 'chat']), model('b', ['chat'])];
    expect(collectCatalogLabels(items)).toEqual(['chat', 'typo']);
    expect(collectCatalogLabels(items, { name: 'a', labels: ['chat'] })).toEqual(['chat']);
    expect(collectCatalogLabels(items, { name: 'a', labels: [] })).toEqual(['chat']);
  });
});