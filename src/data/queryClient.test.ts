import { describe, expect, it } from 'vitest';
import { cacheReplacer, cacheReviver } from './queryClient.ts';

describe('cache serialisation', () => {
  it('round-trips Maps nested in query data', () => {
    const state = { queries: [{ state: { data: new Map([[92550, '2026-12-11T10:00:00Z']]) } }, { state: { data: [1, 2] } }] };
    const back = JSON.parse(JSON.stringify(state, cacheReplacer), cacheReviver);
    expect(back.queries[0].state.data).toBeInstanceOf(Map);
    expect(back.queries[0].state.data.get(92550)).toBe('2026-12-11T10:00:00Z');
    expect(back.queries[1].state.data).toEqual([1, 2]);
  });
});
