import { describe, expect, it } from 'vitest';

import type { ProviderModel } from '../api';
import { mergeProviderModels } from '../models';

function model(id: string, listed: boolean): ProviderModel {
  return {
    id,
    name: null,
    listed_by_provider: listed,
    context_window: null,
    max_output_tokens: null,
    modalities: null,
    price: null,
    price_source: null,
    release_date: null,
  };
}

describe('mergeProviderModels', () => {
  it('keeps provider-listed models when the gateway returns only catalog rows', () => {
    const fromTest = [model('qwen-vl', true), model('llama-3', true)];
    const fromGateway = [model('gpt-4o', false)];
    expect(mergeProviderModels(fromTest, fromGateway).map((m) => m.id)).toEqual([
      'llama-3',
      'qwen-vl',
      'gpt-4o',
    ]);
  });

  it('lets the gateway replace an id when both sides list it', () => {
    const prev = [model('a', true)];
    const next = [{ ...model('a', true), name: 'Renamed' }];
    expect(mergeProviderModels(prev, next)[0]?.name).toBe('Renamed');
  });

  it('merges ids that only differ by casing, keeping the provider-listed row', () => {
    const listed = [model('Qwen4-35B-A3B', true)];
    const deployment = [model('qwen4-35b-a3b', false)];
    expect(mergeProviderModels(deployment, listed).map((m) => m.id)).toEqual(['Qwen4-35B-A3B']);
  });
});