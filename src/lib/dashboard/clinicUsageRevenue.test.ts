import { describe, expect, it } from "vitest";
import { buildUsageRevenue, closedRange, usageTrend } from "./clinicUsageRevenue";

const now = Date.parse("2026-12-01T12:00:00-03:00");
const base = {
  clients: [{ id: "a", full_name: "Ana" }, { id: "b", full_name: "Bia" }, { id: "c", full_name: "Carla" }, { id: "d", full_name: "Dani" }],
  usageById: new Map([
    ["a", { hasAccess: true, lastLoginAt: "2026-11-29T10:00:00-03:00" }],
    ["b", { hasAccess: true, lastLoginAt: "2026-10-01T10:00:00-03:00" }],
    ["c", { hasAccess: true, lastLoginAt: null }],
  ]),
  manual: [
    { client_id: "a", month: "2026-10", revenue: 100000 },
    { client_id: "a", month: "2026-11", revenue: 50000 },
    { client_id: "a", month: "2026-12", revenue: 999999 },
    { client_id: "b", month: "2026-10", revenue: 40000 },
  ],
  ryka: [
    { client_id: "a", period_month: "2026-11-01", revenue_brl: 80000, goal: 70000 },
    { client_id: "b", period_month: "2026-10-01", revenue_brl: 0, goal: 60000 },
  ],
  goalOverrides: [],
  initialById: new Map<string, number | null>([["a", 40000], ["b", 80000]]),
  from: "2026-01",
  to: "2026-12",
  currentMonth: "2026-12",
  now,
};

describe("uso do Clínica Ryka × faturamento", () => {
  it("separa as clientes pelo uso e deixa de fora grupos vazios", () => {
    const { groups } = buildUsageRevenue(base);
    expect(groups.map(g => [g.level, g.clients.length])).toEqual([["em_uso", 1], ["parada", 1], ["sem_uso", 1], ["sem_acesso", 1]]);
  });

  it("soma o faturamento com a regra equipe × Clínica Ryka e ignora o mês em andamento", () => {
    const using = buildUsageRevenue(base).groups.find(g => g.level === "em_uso")!;
    expect(using.total).toBe(180000); // 100 mil (equipe) + 80 mil (Clínica Ryka maior que 50 mil)
    expect(using.monthlyAvg).toBe(90000);
    expect(using.medianGrowth).toBe(1); // 80 mil sobre 40 mil iniciais
  });

  it("conta metas batidas por mês e quem não tem faturamento", () => {
    const result = buildUsageRevenue(base);
    expect(result.goalsSet).toBe(2);
    expect(result.goalsHit).toBe(1);
    expect(result.groups.find(g => g.level === "sem_uso")).toMatchObject({ withRevenue: 0, missing: 1, monthlyAvg: null });
  });

  it("faturamento em risco é a média mensal de quem está em atenção ou parada", () => {
    expect(buildUsageRevenue(base).atRiskMonthly).toBe(40000);
  });

  it("a meta ajustada pela equipe vale no lugar da integração", () => {
    const result = buildUsageRevenue({ ...base, goalOverrides: [{ client_id: "a", month: "2026-11", goal_amount: 90000 }] });
    expect(result.goalsHit).toBe(0);
  });

  it("mantém o mês atual quando o período é só ele", () => {
    expect(closedRange("2026-12", "2026-12", "2026-12")).toEqual({ from: "2026-12", to: "2026-12" });
    expect(closedRange("2026-01", "2026-12", "2026-12")).toEqual({ from: "2026-01", to: "2026-11" });
  });

  it("conta por dia quem acessou nos 14 dias anteriores", () => {
    const trend = usageTrend([
      { client_id: "a", snapshot_date: "2026-11-30", last_login_at: "2026-11-29T10:00:00-03:00" },
      { client_id: "b", snapshot_date: "2026-11-30", last_login_at: "2026-10-01T10:00:00-03:00" },
      { client_id: "x", snapshot_date: "2026-11-30", last_login_at: "2026-11-29T10:00:00-03:00" },
    ], new Set(["a", "b"]));
    expect(trend).toEqual([{ day: "2026-11-30", label: "30/11", using: 1 }]);
  });
});
