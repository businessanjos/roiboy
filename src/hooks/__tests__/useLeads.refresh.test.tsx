import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLeads } from '../useLeads';

const state = vi.hoisted(() => ({ reads: 0, rows: [{ id: 'first', full_name: 'TESTE QA', tags: [] }], pending: false, resolve: undefined as undefined | ((value: unknown) => void), toast: vi.fn() }));
vi.mock('@/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ currentUser: { id: 'user', account_id: 'account' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
  const chain = {
    select: () => chain, eq: () => chain, order: () => chain,
    range: () => {
      state.reads++;
      if (state.pending) return new Promise(resolve => { state.resolve = resolve; });
      return Promise.resolve({ data: state.rows, error: null });
    },
  };
  return chain;
} } }));

beforeEach(() => {
  vi.useFakeTimers();
  state.reads = 0; state.pending = false; state.resolve = undefined;
  state.rows = [{ id: 'first', full_name: 'TESTE QA', tags: [] }];
  state.toast.mockClear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('refreshes at exactly 30 seconds and reads new leads without loading again', async () => {
  const { result, unmount } = renderHook(() => useLeads({ autoRefresh: true }));
  await act(async () => {});
  expect(state.reads).toBe(1);
  expect(result.current.loading).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(29_999); });
  expect(state.reads).toBe(1);
  state.pending = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(state.reads).toBe(2);
  expect(result.current.loading).toBe(false);
  expect(result.current.leads[0].id).toBe('first');
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(state.reads).toBe(2);
  await act(async () => { state.resolve?.({ data: [{ id: 'incoming', tags: [] }, ...state.rows], error: null }); });
  expect(result.current.leads.map(row => row.id)).toEqual(['incoming', 'first']);
  unmount();
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(state.reads).toBe(2);
});

it('preserves unchanged list identity and pauses hidden-tab polls', async () => {
  const { result } = renderHook(() => useLeads({ autoRefresh: true }));
  await act(async () => {});
  const original = result.current.leads;
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(result.current.leads).toBe(original);
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(state.reads).toBe(2);
});

it('does not poll other useLeads consumers or disabled lists', async () => {
  renderHook(() => useLeads());
  renderHook(() => useLeads({ enabled: false, autoRefresh: true }));
  await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
  expect(state.reads).toBe(1);
});