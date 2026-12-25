import { describe, expect, it } from 'vitest';

import type { ProviderResource } from '@/lib/api/types';

import { typeDefaultBaseUrls } from '@/features/providers/server-group';

import { modelListGroupKey, sortModelsForList } from '../list-groups';
import type { ModelView } from '../types';

const meta: ProviderResource['metadata'] = {
  etag: '"1"',
  generation: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  managed_by: 'api',
};

const defaults = typeDefaultBaseUrls([
  {
    type: 'openai',
    core: true,
    default_base_url: 'https://api.openai.com/v1',
    dialects: [],
    auth_methods: ['api_key'],
  },
  {
    type: 'anthropic',
    core: true,
    default_base_url: 'https://api.anthropic.com',
    dialects: [],
    auth_methods: ['api_key'],
  },
]);

function provider(name: string, spec: ProviderResource['spec']): ProviderResource {
  return { name, spec, metadata: meta };
}

function view(partial: Partial<ModelView> & Pick<ModelView, 'name'>): ModelView {
  return {
    model: { name: partial.name, spec: {}, metadata: {} as ModelView['model']['metadata'] },
    displayName: partial.name,
    enabled: true,
    lifecycle: 'ga',
    tier: null,
    tierWeight: 1,
    leaves: [],
    providers: [],
    upstream: [],
    aliases: [],
    modality: 'chat',
    operations: [],
    context: null,
    ...partial,
    name: partial.name,
  };
}

describe('modelListGroupKey', () => {
  const providers = new Map<string, ProviderResource>([
    ['openai-a', provider('openai-a', { type: 'openai', enabled: true })],
    ['anthropic', provider('anthropic', { type: 'anthropic', enabled: true })],
  ]);

  it('uses normalised base URL without port', () => {
    expect(modelListGroupKey(view({ name: 'gpt-4o', providers: ['openai-a'] }), providers, defaults)).toBe(
      'https://api.openai.com',
    );
    expect(modelListGroupKey(view({ name: 'claude', providers: ['anthropic'] }), providers, defaults)).toBe(
      'https://api.anthropic.com',
    );
  });
});

describe('sortModelsForList', () => {
  it('sorts by base URL group then model name', () => {
    const providers = new Map<string, ProviderResource>([
      ['openai', provider('openai', { type: 'openai', enabled: true })],
      ['anthropic', provider('anthropic', { type: 'anthropic', enabled: true })],
    ]);
    const sorted = sortModelsForList(
      [
        view({ name: 'b', providers: ['openai'] }),
        view({ name: 'a', providers: ['anthropic'] }),
        view({ name: 'a', providers: ['openai'] }),
      ],
      providers,
      defaults,
    );
    expect(sorted.map((v) => `${modelListGroupKey(v, providers, defaults)}/${v.name}`)).toEqual([
      'https://api.anthropic.com/a',
      'https://api.openai.com/a',
      'https://api.openai.com/b',
    ]);
  });
});