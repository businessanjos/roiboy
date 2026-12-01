import { describe, expect, it } from "vitest";
import { clinicContactMarker, clinicGoalsChanged, clinicContactUrl, clinicGoalProgress, compareClosestToGoal, matchesClinicGoalBand, readClinicContactMonth, readClinicGoalDetails } from "./clinicGoalMetrics";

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

describe("faixas e ordem das metas", () => {
  const at = (percent: number) => clinicGoalProgress(percent, 100);
  it("filtra quem já bateu e quem falta até 5%, 10%, 20% e 50%", () => {
    expect(matchesClinicGoalBand(at(100), "reached")).toBe(true);
    expect(matchesClinicGoalBand(at(99), "reached")).toBe(false);
    expect(matchesClinicGoalBand(at(95), "5")).toBe(true);
    expect(matchesClinicGoalBand(at(94), "5")).toBe(false);
    expect(matchesClinicGoalBand(at(94), "10")).toBe(true);
    expect(matchesClinicGoalBand(at(89), "10")).toBe(false);
    expect(matchesClinicGoalBand(at(80), "20")).toBe(true);
    expect(matchesClinicGoalBand(at(79), "20")).toBe(false);
    expect(matchesClinicGoalBand(at(50), "50")).toBe(true);
    expect(matchesClinicGoalBand(at(49), "50")).toBe(false);
    expect(matchesClinicGoalBand(at(49), "far")).toBe(true);
  });
  it("não mistura quem já bateu ou está sem meta nas faixas de quanto falta", () => {
    expect(matchesClinicGoalBand(at(120), "5")).toBe(false);
    expect(matchesClinicGoalBand(clinicGoalProgress(500, null), "50")).toBe(false);
    expect(matchesClinicGoalBand(clinicGoalProgress(500, null), "none")).toBe(true);
    expect(matchesClinicGoalBand(clinicGoalProgress(null, 100), "all")).toBe(true);
  });
  it("abre com as mais próximas de bater primeiro, depois quem bateu e por último sem meta", () => {
    const rows = [at(30), at(120), clinicGoalProgress(null, null), at(97), at(100), at(60)];
    expect(rows.sort(compareClosestToGoal).map(r => r.percent)).toEqual([97, 60, 30, 120, 100, null]);
  });
  it("lê a competência do check gravado", () => {
    expect(readClinicContactMonth(`Acompanhamento. ${clinicContactMarker("2026-11")}`)).toBe("2026-11");
    expect(readClinicContactMonth("Contato comum")).toBeNull();
  });
});

import { buildClinicGoalYear, readClinicRykaAccess } from "./clinicGoalMetrics";

describe("ficha da cliente: histórico de metas", () => {
  it("mostra a situação que o Clínica Ryka informou, não a do provisionamento", () => {
    expect(readClinicRykaAccess({ ryka_response: { ryka_status: "inactive", last_login_at: "2026-09-25T13:44:34.692Z" } })).toEqual({ status: "inactive", lastLoginAt: "2026-09-25T13:44:34.692Z" });
    expect(readClinicRykaAccess({ ryka_response: { ryka_status: "active" } }).status).toBe("active");
    expect(readClinicRykaAccess({ ryka_response: {} }).status).toBe("unknown");
    expect(readClinicRykaAccess(null).status).toBe("none");
  });
  it("monta os 12 meses do ano e deixa vazio o mês sem envio", () => {
    const year = buildClinicGoalYear([
      { period_month: "2026-11-01", revenue_brl: 38810, raw_payload: { version: 1, goal_brl: 80000, units: [] } },
      { period_month: "2025-11-01", revenue_brl: 999, raw_payload: { version: 1, goal_brl: 1, units: [] } },
    ], 2026);
    expect(year).toHaveLength(12);
    expect(year[10]).toMatchObject({ month: "2026-11", hasData: true, revenue: 38810, goal: 80000 });
    expect(year[11]).toMatchObject({ month: "2026-12", hasData: false, revenue: null, goal: null });
  });
});
