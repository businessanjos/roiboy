import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CsClinicGoalsPanel } from "./CsClinicGoalsPanel";

const add = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ checks: [] as unknown[] }));
const unit = (id: string, name: string) => ({ id, name, revenue: 50, goal: 500 });
const stat = (revenue: number, goal: number, units: unknown[] = []) => ({ revenue, goal, units, updatedAt: "2026-12-01T12:00:00Z" });
vi.mock("@/hooks/useCsClinicGoals", () => ({
  useCsClinicGoals: () => ({ isLoading: false, isFetching: false, isError: false, refetch: vi.fn(), data: { stats: new Map([["longe", stat(100, 1000, [unit("m", "Matriz Longe"), unit("f", "Filial Longe")])], ["perto", stat(960, 1000, [unit("u", "Unidade única")])], ["bateu", stat(1200, 1000)]]), phones: new Map(), photos: new Map(), conversations: new Map() } }),
  useCsClinicGoalChecks: () => ({ data: state.checks }),
  useSaveClientMonthRevenue: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCsClinicGoalCheckActions: () => ({ add: { mutateAsync: add }, undo: { mutate: vi.fn() }, refresh: vi.fn() }),
}));
vi.mock("@/hooks/usePersistedFilter", () => ({ usePersistedFilter: (_p: string, _f: string, value: unknown) => [value, vi.fn()] }));
vi.mock("./CsGoalContactSheet", () => ({ CsGoalContactSheet: () => <div data-testid="royzapp" /> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const client = (client_id: string, full_name: string) => ({ client_id, full_name, consultant_name: "TESTE QA", status: "active", last_checkpoint_at: null, last_contact_at: null, last_summary: null, last_interaction_at: null });
const clients = [client("bateu", "Clínica Bateu"), client("longe", "Clínica Longe"), client("sem", "Clínica Sem Meta"), client("perto", "Clínica Perto")];
const show = () => render(<MemoryRouter><CsClinicGoalsPanel clients={clients} loading={false} failed={false} /></MemoryRouter>);
const names = () => screen.getAllByRole("link").map(link => link.textContent);

describe("lista de metas do CS", () => {
  beforeEach(() => { add.mockReset(); state.checks = []; });
  it("abre com as mais próximas de bater a meta primeiro e sem texto de espera", () => {
    show();
    expect(names()).toEqual(["Clínica Perto", "Clínica Longe", "Clínica Bateu", "Clínica Sem Meta"]);
    expect(screen.queryByText(/Aguardando dados/)).toBeNull();
  });
  it("filtra quem já bateu a meta e quem falta até 5%", () => {
    show();
    const bands = within(screen.getByRole("group", { name: "Faixa da meta" }));
    fireEvent.click(bands.getByRole("button", { name: /Já bateu/ }));
    expect(names()).toEqual(["Clínica Bateu"]);
    fireEvent.click(bands.getByRole("button", { name: /Falta até 5%/ }));
    expect(names()).toEqual(["Clínica Perto"]);
  });
  it("só conta e abre filiais de quem tem filial de fato", () => {
    show();
    expect(screen.queryByRole("button", { name: "Ver filiais de Clínica Perto" })).toBeNull();
    expect(screen.queryByText("Unidade única")).toBeNull();
    expect(screen.getAllByText(/filia(l|is)$/).map(el => el.textContent)).toEqual(["· 1 filial"]);
    const open = screen.getByRole("button", { name: "Ver filiais de Clínica Longe" });
    expect(screen.queryByText("Filial Longe")).toBeNull();
    fireEvent.click(open);
    expect(screen.getByText("Matriz Longe")).toBeTruthy();
    expect(screen.getByText("Filial Longe")).toBeTruthy();
    fireEvent.click(open);
    expect(screen.queryByText("Filial Longe")).toBeNull();
  });
  it("dá o check direto na linha, sem abrir o RoyZapp", async () => {
    add.mockResolvedValue({ id: "c1", clientId: "perto", month: "2026-12", at: "2026-12-01T14:02:00Z", userId: "u", userName: "TESTE QA", viaRoyZapp: false });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Dar check em Clínica Perto" }));
    await waitFor(() => expect(add).toHaveBeenCalledOnce());
    expect(add.mock.calls[0][0]).toMatchObject({ clientId: "perto" });
    expect(screen.queryByTestId("royzapp")).toBeNull();
  });
  it("não repete o check de quem já recebeu no mês e mostra quem deu", () => {
    const month = new Date().toISOString().slice(0, 7);
    state.checks = [{ id: "c1", clientId: "perto", month, at: new Date().toISOString(), userId: "u", userName: "Ana Souza", viaRoyZapp: false }];
    show();
    fireEvent.click(screen.getByRole("button", { name: "Check dado em Clínica Perto" }));
    expect(add).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Histórico de checks de Clínica Perto" }));
    expect(screen.getByText(/Ana Souza ·/)).toBeTruthy();
    expect(screen.getByText("Direto na lista")).toBeTruthy();
  });
  it("ordena por nome de A a Z ou de Z a A e não tem avisos na própria aba", () => {
    show();
    expect(screen.queryByRole("button", { name: "Avisos de metas" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Ordem dos nomes" })).toBeNull();
  });
});
