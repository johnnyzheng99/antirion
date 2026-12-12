import { describe, expect, it } from 'vitest';

import type { ProviderResource } from '@/lib/api/types';

import {
  baseUrlWithoutPort,
  groupProvidersByServer,
  providerBaseUrlGroupKey,
  providerGroupTitle,
  typeDefaultBaseUrls,
} from '../server-group';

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
    type: 'openai_compatible',
    core: false,
    default_base_url: null,
    dialects: [],
    auth_methods: ['api_key'],
  },
  {
    type: 'ollama_native',
    core: false,
    default_base_url: null,
    dialects: [],
    auth_methods: ['api_key'],
  },
]);

function provider(partial: Pick<ProviderResource, 'name'> & Partial<ProviderResource>): ProviderResource {
  return {
    spec: { type: 'openai_compatible', enabled: true },
    metadata: meta,
    ...partial,
    name: partial.name,
  };
}

describe('baseUrlWithoutPort', () => {
  it('drops the port and normalises the host', () => {
    expect(baseUrlWithoutPort('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1');
    expect(baseUrlWithoutPort('HTTP://LocalHost:8080/')).toBe('http://localhost');
  });
});

describe('providerBaseUrlGroupKey', () => {
  it('groups local URLs by host without port', () => {
    const a = provider({
      name: 'local-a',
      spec: { type: 'openai_compatible', base_url: 'http://127.0.0.1:8080/v1/', enabled: true },
    });
    const b = provider({
      name: 'local-b',
      spec: { type: 'openai_compatible', base_url: 'http://127.0.0.1:11434/v1', enabled: true },
    });
    expect(providerBaseUrlGroupKey(a, defaults)).toBe('http://127.0.0.1');
    expect(providerBaseUrlGroupKey(a, defaults)).toBe(providerBaseUrlGroupKey(b, defaults));
  });

  it('groups cloud providers on the default API host', () => {
    const a = provider({ name: 'openai-a', spec: { type: 'openai', enabled: true } });
    const b = provider({
      name: 'openai-b',
      spec: { type: 'openai', base_url: 'https://api.openai.com/v1', enabled: true },
    });
    expect(providerBaseUrlGroupKey(a, defaults)).toBe('https://api.openai.com');
    expect(providerBaseUrlGroupKey(b, defaults)).toBe(providerBaseUrlGroupKey(a, defaults));
  });
});

describe('providerGroupTitle', () => {
  it('lists deduped built-in type labels in the group', () => {
    const list = [
      provider({
        name: 'vllm',
        spec: { type: 'openai_compatible', base_url: 'http://localhost:8000/v1', enabled: true },
      }),
      provider({
        name: 'ollama',
        spec: { type: 'ollama_native', base_url: 'http://localhost:11434', enabled: true },
      }),
    ];
    expect(providerGroupTitle(list, defaults)).toBe('Ollama, OpenAI-compatible (http://localhost)');
  });

  it('omits the URL for default cloud endpoints', () => {
    const list = [provider({ name: 'openai', spec: { type: 'openai', enabled: true } })];
    expect(providerGroupTitle(list, defaults)).toBe('OpenAI');
  });

  it('shows a custom cloud host', () => {
    const list = [
      provider({
        name: 'openai-eu',
        spec: { type: 'openai', base_url: 'https://eu.api.openai.com/v1', enabled: true },
      }),
    ];
    expect(providerGroupTitle(list, defaults)).toBe('OpenAI (https://eu.api.openai.com)');
  });
});

describe('groupProvidersByServer', () => {
  it('merges providers on the same base host and titles by type labels', () => {
    const list = [
      provider({ name: 'b', spec: { type: 'openai_compatible', base_url: 'http://localhost:11434/v1', enabled: true } }),
      provider({ name: 'a', spec: { type: 'ollama_native', base_url: 'http://localhost:8080/', enabled: true } }),
    ];
    const groups = groupProvidersByServer(list, defaults);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe('Ollama, OpenAI-compatible (http://localhost)');
    expect(groups[0]?.items.map((p) => p.name)).toEqual(['a', 'b']);
  });
});