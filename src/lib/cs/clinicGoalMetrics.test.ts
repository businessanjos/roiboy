import { describe, expect, it } from "vitest";
import { clinicContactMarker, clinicGoalsChanged, clinicContactUrl, clinicGoalProgress, readClinicGoalDetails } from "./clinicGoalMetrics";

describe("metas de clínicas", () => {
  it("abre o telefone no RoyZapp CS sem mensagem pronta", () => {
    const url = new URL(clinicContactUrl("cliente-1", "Rafaela", "+55 (11) 99999-1234"), "https://iamroy.app");
    expect(url.pathname).toBe("/roy-zapp");
    expect(Object.fromEntries(url.searchParams)).toEqual({ sector: "operacoes", newPhone: "5511999991234", newName: "Rafaela", clientId: "cliente-1" });
  });
  it("separa o check de contato pela competência", () => {
    expect(clinicContactMarker("2026-12")).toBe("[meta-clinica:2026-12]");
    expect(clinicContactMarker("2027-01")).not.toBe(clinicContactMarker("2026-12"));
  });
  it("abre a conversa existente sem solicitar criação ou reabertura", () => {
    const url = new URL(clinicContactUrl("cliente-1", "Rafaela", "+5511999991234", "conversa-1"), "https://iamroy.app");
    expect(Object.fromEntries(url.searchParams)).toEqual({ sector: "operacoes", conversation: "conversa-1" });
  });
  it("não inventa percentual quando falta meta ou faturamento", () => {
    expect(clinicGoalProgress(2500, null).percent).toBeNull();
    expect(clinicGoalProgress(null, 5000).reached).toBe(false);
    expect(clinicGoalProgress(2500, 0).percent).toBeNull();
  });
  it("calcula falta e superação sem limitar o percentual real", () => {
    expect(clinicGoalProgress(2500, 5000)).toEqual({ percent: 50, remaining: 2500, exceeded: 0, reached: false });
    expect(clinicGoalProgress(6000, 5000)).toEqual({ percent: 120, remaining: 0, exceeded: 1000, reached: true });
  });
  it("mantém matriz/filiais separadas, sem duplicar o consolidado", () => {
    const details = readClinicGoalDetails({ version: 1, goal_brl: 10000, units: [{ id: "matriz", name: "Matriz", revenue_brl: 6000, goal_brl: 5000 }, { id: "filial", name: "Filial", revenue_brl: 2000, goal_brl: 5000 }, { id: "filial", name: "Duplicada", revenue_brl: 2000 }] });
    expect(details.goal).toBe(10000);
    expect(details.units).toHaveLength(2);
    expect(details.units[1].revenue).toBe(2000);
    expect(readClinicGoalDetails({ goal_brl: 10000 }).goal).toBeNull();
  });
});
describe("clinicGoalsChanged", () => {
  it("recarrega só quando chega um envio mais novo que o já exibido", () => {
    expect(clinicGoalsChanged(undefined, "2026-12-01T13:00:00Z")).toBe(false);
    expect(clinicGoalsChanged("2026-12-01T13:00:00Z", "2026-12-01T13:00:00Z")).toBe(false);
    expect(clinicGoalsChanged(null, null)).toBe(false);
    expect(clinicGoalsChanged(null, "2026-12-01T13:00:00Z")).toBe(true);
    expect(clinicGoalsChanged("2026-12-01T13:00:00Z", "2026-12-01T13:02:00Z")).toBe(true);
  });
});
