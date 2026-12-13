import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useMainScrolled } from '../hooks';

function scrollMain(main: HTMLElement, top: number) {
  main.scrollTop = top;
  main.dispatchEvent(new Event('scroll'));
}

async function flushScroll() {
  await act(async () => {
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  });
}

describe('useMainScrolled', () => {
  let main: HTMLElement;

  beforeEach(() => {
    main = document.createElement('main');
    main.id = 'main';
    main.style.height = '200px';
    main.style.overflow = 'auto';
    document.body.append(main);
    main.scrollTop = 0;
  });

  afterEach(() => {
    main.remove();
  });

  it('stays expanded near the top and compacts only after a clear scroll with hysteresis', async () => {
    const { result } = renderHook(() => useMainScrolled());
    await waitFor(() => expect(result.current).toBe(false));

    scrollMain(main, 40);
    await flushScroll();
    expect(result.current).toBe(false);

    scrollMain(main, 60);
    await flushScroll();
    expect(result.current).toBe(true);

    scrollMain(main, 20);
    await flushScroll();
    expect(result.current).toBe(true);

    scrollMain(main, 4);
    await flushScroll();
    expect(result.current).toBe(false);
  });
});