import { describe, expect, it } from "vitest";
import { filterInstallments, searchCommissionEntries } from "./crCommissionView";

describe("pesquisa de lançamentos", () => {
  const rows = [
    { clinic_name: "José Vinícius Dias", recipient_name: "Darlan Ferreira" },
    { clinic_name: "Clínica Renata", recipient_name: "Jonathan Marcato" },
  ];
  it("pesquisa clínica sem depender de acentos ou maiúsculas", () => {
    expect(searchCommissionEntries(rows, "JOSE vinicius")).toEqual([rows[0]]);
  });
  it("pesquisa vendedor e exige todas as palavras", () => {
    expect(searchCommissionEntries(rows, "renata jonathan")).toEqual([rows[1]]);
    expect(searchCommissionEntries(rows, "renata darlan")).toEqual([]);
  });
  it("preserva todos os lançamentos quando a pesquisa está vazia", () => {
    expect(searchCommissionEntries(rows, "  ")).toEqual(rows);
  });
});
describe("conferência de parcelas", () => {
  const row = (day: string, recipientKey: string, isExternal = false) => ({
    key: day + recipientKey, dealId: "d", clinicName: "Clínica", recipientKey, recipientName: "Nome", isExternal,
    contractKind: "anual" as const, amountCents: 250000, dueDate: day, paidOn: null, day, status: "a_vencer" as const,
  });
  const rows = [row("2026-10-13", "user:a"), row("2026-11-13", "user:a"), row("2026-12-13", "ext:b", true), row("2027-01-13", "user:a")];
  it("mostra só as parcelas do mês e do vendedor escolhidos", () => {
    expect(filterInstallments(rows, { month: "2026-11", recipient: "todos", type: "todos" }, "2026-12").map(r => r.day)).toEqual(["2026-11-13"]);
    expect(filterInstallments(rows, { month: "2026-12", recipient: "user:a", type: "todos" }, "2026-12")).toEqual([]);
    expect(filterInstallments(rows, { month: "2026-12", recipient: "todos", type: "externo" }, "2026-12").map(r => r.day)).toEqual(["2026-12-13"]);
  });
  it("em todo o período vai de novembro/2026 até o mês atual", () => {
    expect(filterInstallments(rows, { month: "todos", recipient: "todos", type: "todos" }, "2026-12").map(r => r.day)).toEqual(["2026-11-13", "2026-12-13"]);
  });
});
