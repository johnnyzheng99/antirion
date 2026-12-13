import { describe, expect, it } from 'vitest';

import type { DeploymentResource, ModelResource } from '@/lib/api/types';

import type { DeploymentCapabilities } from '../catalog';
import { OPERATION_LABEL, effectiveOperations, operationDisplayLabels, viewSupportsEndpoint } from '../operations';
import { OPERATION_FILTER_OPTIONS } from '@/features/routing/model-filter';
import { toModelView, type ModelView } from '../types';

const meta: ModelResource['metadata'] = {
  etag: '"1"',
  generation: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  managed_by: 'api',
};

describe('effectiveOperations', () => {
  it('prefers stated operations over upstream inference', () => {
    expect(
      effectiveOperations({ operations: { value: ['speech'], source: 'deployment' } }, 'whisper-1'),
    ).toEqual(['speech']);
  });

  it('infers transcribe from upstream name when unset', () => {
    expect(effectiveOperations(undefined, 'openai/whisper-large')).toEqual(['transcribe']);
  });

  it('includes vision when the deployment capability flag is on', () => {
    expect(effectiveOperations({ vision: { value: true, source: 'deployment' } }, 'gpt-4o')).toEqual([
      'generate',
      'vision',
    ]);
  });

  it('includes vision when listed in capabilities.operations', () => {
    expect(
      effectiveOperations(
        { operations: { value: ['vision', 'generate'], source: 'deployment' } },
        'qwen-vl',
      ),
    ).toEqual(['vision', 'generate']);
  });
});

describe('viewSupportsEndpoint', () => {
  it('matches speech when any leaf has speech operation', () => {
    const dep: DeploymentResource = {
      name: 'openai/tts-1',
      spec: { provider: 'openai', model: 'tts-1' },
      metadata: meta,
    };
    const model: ModelResource = {
      name: 'my-tts',
      spec: { enabled: true, target: 'openai/tts-1' },
      metadata: meta,
    };
    const caps: Record<string, DeploymentCapabilities | null> = {
      'openai/tts-1': {
        deployment: 'openai/tts-1',
        provider: 'openai',
        type: 'openai',
        capabilities: { operations: { value: ['speech'], source: 'deployment' } },
      },
    };
    const view = toModelView(model, new Map([[dep.name, dep]]), new Map(), caps);
    expect(viewSupportsEndpoint(view, 'speech', caps, new Map([[dep.name, dep]]))).toBe(true);
    expect(viewSupportsEndpoint(view, 'transcriptions', caps, new Map([[dep.name, dep]]))).toBe(false);
  });
});

describe('operation labels', () => {
  it('names audio_task distinctly from classic speech-to-text everywhere', () => {
    expect(OPERATION_LABEL.transcribe).toBe('Speech-to-text');
    expect(OPERATION_LABEL.audio_task).toBe('Aligned speech-to-text');
    expect(operationDisplayLabels(['transcribe', 'audio_task'])).toEqual([
      'Speech-to-text',
      'Aligned speech-to-text',
    ]);
    expect(OPERATION_FILTER_OPTIONS.find((o) => o.value === 'audio_task')?.label).toBe(
      'Aligned speech-to-text',
    );
  });
});