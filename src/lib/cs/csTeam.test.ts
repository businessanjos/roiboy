import { describe, expect, it } from "vitest";
import { isCsTeamRoleName } from "./csTeam";

describe("isCsTeamRoleName", () => {
  it("aceita só as funções de CS/CX", () => {
    for (const role of ["CS", "CX", "Supervisor CX", "Consultor"]) expect(isCsTeamRoleName(role)).toBe(true);
  });
  it("deixa de fora comercial, marketing, financeiro e funções gerais", () => {
    for (const role of ["Comercial · Head · Sênior", "Comercial · Closer", "Comercial · SDR", "Marketing", "Financeiro", "Head", "Admin", "Suporte", "Mentor", null]) expect(isCsTeamRoleName(role)).toBe(false);
  });
});
