import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CsGoalContactSheet } from "./CsGoalContactSheet";

const mutateAsync = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useClientCheckins", () => ({ useCreateCheckin: () => ({ mutateAsync, isPending: false }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const contact = { id: "cliente-qa", name: "TESTE QA", phone: "+5511999991234", month: "2026-12", contacted: false };

describe("contato sobre o CS", () => {
  beforeEach(() => { mutateAsync.mockReset(); });
  it("não registra contato apenas por abrir ou voltar", () => {
    const onClose = vi.fn();
    render(<CsGoalContactSheet contact={contact} onClose={onClose} onConfirmed={vi.fn()} />);
    expect(mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar à lista" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mutateAsync).not.toHaveBeenCalled();
  });
  it("registra o check somente com confirmação explícita e não repete", async () => {
    mutateAsync.mockResolvedValue(undefined);
    const onConfirmed = vi.fn();
    render(<CsGoalContactSheet contact={contact} onClose={vi.fn()} onConfirmed={onConfirmed} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar contato realizado" }));
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledOnce());
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ clientId: "cliente-qa", channel: "whatsapp", kind: "contato", summary: expect.stringContaining("[meta-clinica:2026-12]") }));
    fireEvent.click(screen.getByRole("button", { name: "Contato realizado" }));
    expect(mutateAsync).toHaveBeenCalledOnce();
  });
  it("falha não marca contato como concluído", async () => {
    mutateAsync.mockRejectedValue(new Error("Falha"));
    const onConfirmed = vi.fn();
    render(<CsGoalContactSheet contact={contact} onClose={vi.fn()} onConfirmed={onConfirmed} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar contato realizado" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirmar contato realizado" }).hasAttribute("disabled")).toBe(false);
  });
});