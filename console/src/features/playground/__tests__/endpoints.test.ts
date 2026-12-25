import { describe, expect, it } from 'vitest';

import type { ModelView } from '@/features/models/types';
import type { ModelResource, ProviderResource } from '@/lib/api/types';

import {
  playgroundCallableModel,
  decisionDataPlaneEndpoint,
  defaultModelForEndpoint,
  modelEligibleForDecisions,
  playgroundModelsForEndpoint,
  sanitizePlaygroundBody,
} from '../endpoints';

const meta: ModelResource['metadata'] = {
  etag: '"1"',
  generation: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  managed_by: 'api',
};

function view(partial: Partial<ModelView> & Pick<ModelView, 'name'>): ModelView {
  return {
    model: { name: partial.name, spec: { enabled: true }, metadata: meta },
    displayName: partial.name,
    enabled: true,
    lifecycle: 'ga',
    tier: null,
    tierWeight: 1,
    leaves: [],
    providers: [],
    upstream: [],
    aliases: [],
    modality: 'other',
    operations: [],
    context: null,
    ...partial,
  };
}

describe('playgroundCallableModel', () => {
  it('includes hidden models but not disabled ones', () => {
    const publicModel = view({ name: 'gpt-4o' });
    const hidden = view({
      name: 'aiserver1llm/qwen4-35b-a3b',
      model: { name: 'aiserver1llm/qwen4-35b-a3b', spec: { visibility: 'internal' }, metadata: meta },
    });
    const off = view({ name: 'off', enabled: false, model: { name: 'off', spec: { enabled: false }, metadata: meta } });
    expect(playgroundCallableModel(publicModel)).toBe(true);
    expect(playgroundCallableModel(hidden)).toBe(true);
    expect(playgroundCallableModel(off)).toBe(false);
    expect(playgroundModelsForEndpoint([publicModel, hidden, off], 'chat_completions').map((m) => m.name)).toEqual([
      'gpt-4o',
      'aiserver1llm/qwen4-35b-a3b',
    ]);
  });
});

describe('Decisions playground models', () => {
  it('offers Cloudflare Clef and local Jev decision models', () => {
    const clef = view({ name: 'clef-flash', providers: ['cloudflare'], upstream: ['@cf/cloudflare/clef-flash'] });
    const local = view({
      name: 'aiserver2decision/jev',
      providers: ['aiserver2decision'],
      upstream: ['jev'],
    });
    expect(modelEligibleForDecisions(clef)).toBe(true);
    expect(modelEligibleForDecisions(local)).toBe(true);
    expect(playgroundModelsForEndpoint([clef, local], 'decisions').map((m) => m.name)).toEqual([
      'clef-flash',
      'aiserver2decision/jev',
    ]);
  });

  it('defaults to clef-flash when switching away from a chat model', () => {
    const clef = view({ name: 'clef-flash', providers: ['cloudflare'] });
    const local = view({ name: 'aiserver2decision/jev', providers: ['aiserver2decision'] });
    expect(defaultModelForEndpoint([clef, local], 'decisions', 'aiserver2decision/jev')).toBe('aiserver2decision/jev');
    expect(defaultModelForEndpoint([clef, local], 'decisions', 'some-chat')).toBe('clef-flash');
  });

  it('picks decisions vs systemone from the provider type', () => {
    const clef = view({ name: 'clef-flash', providers: ['cloudflare'] });
    const jev = view({ name: 'aiserver2decision/jev', providers: ['aiserver2decision'] });
    const providers = new Map<string, ProviderResource>([
      [
        'cloudflare',
        { name: 'cloudflare', spec: { type: 'cloudflare' }, metadata: meta },
      ],
      [
        'aiserver2decision',
        { name: 'aiserver2decision', spec: { type: 'openai_compatible' }, metadata: meta },
      ],
    ]);
    expect(decisionDataPlaneEndpoint(clef, providers)).toBe('decisions');
    expect(decisionDataPlaneEndpoint(jev, providers)).toBe('systemone');
  });

  it('strips stream fields for non-streaming endpoints', () => {
    expect(sanitizePlaygroundBody('decisions', { stream: false, state: 'x' })).toEqual({ state: 'x' });
  });
});