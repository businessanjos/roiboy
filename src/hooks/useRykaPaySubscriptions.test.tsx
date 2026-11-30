import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PayResult } from "@/lib/rykaPay";
import { readPaySubscriptionsCache, writePaySubscriptionsCache } from "@/lib/sales/paySubscriptionsCache";
import { useRykaPaySubscriptions } from "./useRykaPaySubscriptions";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ currentUser: { account_id: "account-1", id: "user-1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

const owner = { accountId: "account-1", userId: "user-1" };
const target = { clientId: "client-1" };
const result = (generatedAt: string): PayResult => ({ state: "ready", subscriptions: [], partial: false, generatedAt, productName: "CR" });
const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("useRykaPaySubscriptions — leitura guardada", () => {
  beforeEach(() => {
    localStorage.clear();
    invoke.mockReset();
  });

  it("faz a primeira leitura e reabre com ela sem nova consulta, inclusive ao focar a janela", async () => {
    invoke.mockResolvedValue({ data: result("2026-11-30T18:00:00.000Z"), error: null });
    const first = renderHook(() => useRykaPaySubscriptions(target, true, true), { wrapper: wrapper(client()) });
    await waitFor(() => expect(first.result.current.data?.generatedAt).toBe("2026-11-30T18:00:00.000Z"));
    expect(invoke).toHaveBeenCalledTimes(1);
    first.unmount();

    const reopened = renderHook(() => useRykaPaySubscriptions(target, true, true), { wrapper: wrapper(client()) });
    expect(reopened.result.current.data?.generatedAt).toBe("2026-11-30T18:00:00.000Z");
    expect(reopened.result.current.isFetching).toBe(false);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("só substitui a leitura guardada quando a atualização manual é chamada", async () => {
    writePaySubscriptionsCache(owner, target, result("2026-11-30T18:00:00.000Z"));
    invoke.mockResolvedValue({ data: result("2026-11-30T18:55:00.000Z"), error: null });
    const hook = renderHook(() => useRykaPaySubscriptions(target, true, true), { wrapper: wrapper(client()) });
    expect(hook.result.current.data?.generatedAt).toBe("2026-11-30T18:00:00.000Z");
    expect(invoke).not.toHaveBeenCalled();

    await act(async () => { await hook.result.current.refetch(); });
    expect(invoke).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(hook.result.current.data?.generatedAt).toBe("2026-11-30T18:55:00.000Z"));
    expect(readPaySubscriptionsCache(owner, target)?.data.generatedAt).toBe("2026-11-30T18:55:00.000Z");
  });

  it("mantém a verificação do ganho fora do cache da aba", async () => {
    writePaySubscriptionsCache(owner, target, result("2026-11-30T18:00:00.000Z"));
    invoke.mockResolvedValue({ data: result("2026-11-30T18:55:00.000Z"), error: null });
    const hook = renderHook(() => useRykaPaySubscriptions(target), { wrapper: wrapper(client()) });
    await waitFor(() => expect(hook.result.current.data?.generatedAt).toBe("2026-11-30T18:55:00.000Z"));
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(readPaySubscriptionsCache(owner, target)?.data.generatedAt).toBe("2026-11-30T18:00:00.000Z");
  });
});
