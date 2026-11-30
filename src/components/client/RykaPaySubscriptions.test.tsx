import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PayResult } from "@/lib/rykaPay";
import { RykaPaySubscriptions } from "./RykaPaySubscriptions";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ currentUser: { account_id: "account-1", id: "user-1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

const result = (generatedAt: string): PayResult => ({
  state: "ready", partial: false, generatedAt, productName: "CR",
  subscriptions: [{ id: "sub-1", productId: "cr", productName: "CR", status: "ativa", period: "mensal", invoices: [] }],
});
const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("RykaPaySubscriptions", () => {
  beforeEach(() => { localStorage.clear(); invoke.mockReset(); });

  it("reabre a última leitura e consulta novamente só no botão Atualizar", async () => {
    invoke.mockResolvedValueOnce({ data: result("2026-11-30T18:00:00.000Z"), error: null });
    const first = render(<RykaPaySubscriptions clientId="client-1" />, { wrapper: wrapper(client()) });
    await screen.findByText(/Consultado em 30\/11\/2026/);
    expect(invoke).toHaveBeenCalledTimes(1);
    first.unmount();

    invoke.mockResolvedValueOnce({ data: result("2026-11-30T18:55:00.000Z"), error: null });
    render(<RykaPaySubscriptions clientId="client-1" />, { wrapper: wrapper(client()) });
    expect(screen.getByText(/Consultado em 30\/11\/2026, 15:00:00/)).toBeTruthy();
    expect(invoke).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar assinaturas" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    await screen.findByText(/Consultado em 30\/11\/2026, 15:55:00/);
  });
});
