import { describe, expect, it } from 'vitest';

import { blankModelFilter, modelFilterFrom, modelFilterTo } from '../model-filter';

describe('model_filter', () => {
  it('round-trips placement, pace and operations', () => {
    const draft = {
      ...blankModelFilter(),
      placement: 'local' as const,
      pace: 'ultra' as const,
      operations: ['generate' as const, 'embed' as const],
      labels: ['chat', 'vision-routed'],
    };
    const json = modelFilterTo(draft);
    expect(json).toEqual({
      placement: 'local',
      pace: 'ultra',
      operations: ['generate', 'embed'],
      labels: ['chat', 'vision-routed'],
    });
    expect(modelFilterFrom({ model_filter: json })).toEqual(draft);
  });

  it('omits an empty filter from config', () => {
    expect(modelFilterTo(blankModelFilter())).toBeUndefined();
  });
});