import { describe, expect, it } from 'vitest';

import type { DeploymentResource, ModelResource } from '@/lib/api/types';

import { planAddManyRows } from '../add-many';

const meta = {
  etag: '"1"',
  generation: 1,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  managed_by: 'api' as const,
};

describe('planAddManyRows', () => {
  it('reuses deployments and skips existing model names', () => {
    const deployments: DeploymentResource[] = [
      {
        name: 'openai-gpt-4o-mini',
        spec: { provider: 'openai', model: 'gpt-4o-mini' },
        metadata: meta,
      },
    ];
    const models: ModelResource[] = [
      { name: 'openai/gpt-4o', spec: { target: 'x' }, metadata: meta },
    ];
    const rows = planAddManyRows(
      'openai',
      ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1'],
      deployments,
      models,
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      upstream: 'gpt-4o-mini',
      name: 'openai/gpt-4o-mini',
      existingDeployment: 'openai-gpt-4o-mini',
      skipReason: null,
    });
    expect(rows[1]?.skipReason).toBe('Model name already exists');
    expect(rows[2]?.createsDeployment).toBe('openai-gpt-4-1');
  });
});