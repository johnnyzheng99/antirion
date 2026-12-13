import { describe, expect, it } from 'vitest';

import { compareModelsRoutingTab } from '../types';

describe('compareModelsRoutingTab', () => {
  it('lists exact model names before wildcards and catch-all * last', () => {
    const names = ['*', 'gpt-4o', 'vendor/*', 'balanced'].sort((a, b) =>
      compareModelsRoutingTab({ name: a }, { name: b }),
    );
    expect(names).toEqual(['balanced', 'gpt-4o', 'vendor/*', '*']);
  });
});