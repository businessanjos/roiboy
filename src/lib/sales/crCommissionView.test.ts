import { describe, expect, it } from "vitest";
import { searchCommissionEntries } from "./crCommissionView";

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