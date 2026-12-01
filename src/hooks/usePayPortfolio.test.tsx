import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { usePayPortfolio } from "./usePayPortfolio";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), stored: vi.fn(), cache: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ currentUser: { id: "qa-user", account_id: "qa-account" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ select: () => ({ maybeSingle: mocks.stored }) }),
  functions: { invoke: mocks.invoke },
} }));
vi.mock("@/lib/sales/payPortfolioCache", () => ({ readPortfolioCache: mocks.cache, writePortfolioCache: vi.fn() }));

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("atualização automática da carteira de assinaturas", () => {
  it("preserva a leitura guardada e consulta novamente aos 10 minutos, não antes", async () => {
    const data = { generatedAt: new Date().toISOString(), partial: false, clinics: [] };
    mocks.cache.mockReturnValue({ data, at: Date.now() });
    mocks.stored.mockResolvedValue({ data: { data } });
    const refreshed = { ...data, generatedAt: new Date(Date.now() + 600_000).toISOString() };
    mocks.invoke.mockResolvedValue({ data: refreshed, error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => usePayPortfolio(true), { wrapper });
    await waitFor(() => expect(mocks.stored).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(hook.result.current.data).toEqual(data);
    expect(mocks.invoke).not.toHaveBeenCalled();
    vi.useFakeTimers();
    // Re-mount under fake timers so React Query schedules its interval on the controlled clock.
    hook.unmount();
    const live = renderHook(() => usePayPortfolio(true), { wrapper });
    await act(async () => { await vi.advanceTimersByTimeAsync(599_999); });
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(live.result.current.data).toEqual(data);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(live.result.current.data).toEqual(refreshed);
    live.unmount();
    client.clear();
  });
});