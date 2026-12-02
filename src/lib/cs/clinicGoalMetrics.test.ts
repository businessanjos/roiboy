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

import { buildClinicGoalYear, readClinicRykaAccess, resolveClinicRevenue, resolveClinicGoal, summarizeClinicGoalYear } from "./clinicGoalMetrics";

describe("ficha da cliente: histórico de metas", () => {
  it("mantém a meta editada no ROY mesmo com novo valor da integração, e restaura a origem ao remover o ajuste", () => {
    expect(resolveClinicGoal(102000, 120000).goal).toBe(102000);
    expect(resolveClinicGoal(null, 120000).goal).toBe(120000);
    const months = buildClinicGoalYear([], 2026, [], [{ month: "2026-11", goal_amount: 102000 }]);
    expect(months[10]).toMatchObject({ goal: 102000, manualGoal: 102000, hasData: true });
    expect(months[11].goal).toBeNull();
  });
  it("mostra a situação que o Clínica Ryka informou, não a do provisionamento", () => {
    expect(readClinicRykaAccess({ ryka_response: { ryka_status: "inactive", last_login_at: "2026-09-25T13:44:34.692Z" } })).toEqual({ status: "inactive", lastLoginAt: "2026-09-25T13:44:34.692Z", activeAt: null });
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
  it("o valor da consultora permanece; o do Clínica Ryka só vale quando é maior", () => {
    expect(resolveClinicRevenue(50000, 38810)).toMatchObject({ revenue: 50000, adjusted: true, rykaRevenue: 38810 });
    expect(resolveClinicRevenue(50000, 61000)).toMatchObject({ revenue: 61000, adjusted: false, manualRevenue: 50000 });
    expect(resolveClinicRevenue(50000, null)).toMatchObject({ revenue: 50000, adjusted: true });
    expect(resolveClinicRevenue(null, 38810)).toMatchObject({ revenue: 38810, adjusted: false });
    expect(resolveClinicRevenue(null, null).revenue).toBeNull();
  });
  it("mês só com valor informado pela equipe aparece na ficha, com a meta do Clínica Ryka quando existe", () => {
    const year = buildClinicGoalYear([{ period_month: "2026-11-01", revenue_brl: 38810, raw_payload: { version: 1, goal_brl: 80000, units: [] } }], 2026, [{ month: "2026-11", revenue: 50000 }, { month: "2026-03", revenue: "1200" }]);
    expect(year[10]).toMatchObject({ revenue: 50000, goal: 80000, adjusted: true, rykaRevenue: 38810 });
    expect(year[2]).toMatchObject({ hasData: true, revenue: 1200, goal: null });
  });
  it("resume o ano só com os meses registrados", () => {
    const year = buildClinicGoalYear([
      { period_month: "2026-11-01", revenue_brl: 92000, raw_payload: { version: 1, goal_brl: 83000, units: [] } },
      { period_month: "2026-12-01", revenue_brl: 3599, raw_payload: { version: 1, goal_brl: 91091, units: [] } },
    ], 2026, [{ month: "2026-10", revenue: 40000 }]);
    expect(summarizeClinicGoalYear(year)).toEqual({ months: 3, total: 135599, average: 135599 / 3, withGoal: 2, reached: 1, best: { month: "2026-11", revenue: 92000 } });
    expect(summarizeClinicGoalYear(buildClinicGoalYear([], 2026))).toMatchObject({ months: 0, average: null, best: null });
  });
});
