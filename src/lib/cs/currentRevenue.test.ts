import { describe, expect, it } from "vitest";
import { pickCurrentRevenue, saoPauloMonth } from "../../../supabase/functions/list-clients/currentRevenue";
import { formatRevenueMonth, revenueGrowthPct } from "./clientRevenue";

describe("Fat. Atual da lista de clientes", () => {
  const legacy = { current_revenue: 85216.72, current_revenue_month: "2026-10" };

  it("usa o mês fechado mais recente, mesmo quando só o Clínica Ryka enviou", () => {
    const result = pickCurrentRevenue(
      [{ month: "2026-10", revenue: 22747.5 }],
      [{ period_month: "2026-11-01", revenue_brl: 46412.66 }, { period_month: "2026-12-01", revenue_brl: 0 }],
      { current_revenue: 22747.5, current_revenue_month: "2026-10" },
      "2026-12",
    );
    expect(result).toEqual({ revenue: 46412.66, month: "2026-11" });
  });

  it("nunca mostra o mês em andamento", () => {
    const result = pickCurrentRevenue([{ month: "2026-12", revenue: 9000 }, { month: "2026-11", revenue: 500000 }], [{ period_month: "2026-12-01", revenue_brl: 1200 }], legacy, "2026-12");
    expect(result).toEqual({ revenue: 500000, month: "2026-11" });
  });

  it("mantém o valor da equipe, e o do Clínica Ryka só vale quando é maior", () => {
    expect(pickCurrentRevenue([{ month: "2026-11", revenue: 183022 }], [{ period_month: "2026-11-01", revenue_brl: 7850 }], legacy, "2026-12").revenue).toBe(183022);
    expect(pickCurrentRevenue([{ month: "2026-11", revenue: 50000 }], [{ period_month: "2026-11-01", revenue_brl: 61000 }], legacy, "2026-12").revenue).toBe(61000);
  });

  it("zero do Clínica Ryka não vira mês com faturamento", () => {
    const result = pickCurrentRevenue([{ month: "2026-10", revenue: 85216.72 }], [{ period_month: "2026-11-01", revenue_brl: 0 }], legacy, "2026-12");
    expect(result).toEqual({ revenue: 85216.72, month: "2026-10" });
  });

  it("sem nenhum mês fechado, fica o que já estava na ficha", () => {
    expect(pickCurrentRevenue([], [], { current_revenue: null, current_revenue_month: null }, "2026-12")).toEqual({ revenue: null, month: null });
  });

  it("vira o mês pelo calendário de São Paulo", () => {
    expect(saoPauloMonth(new Date("2026-12-01T02:00:00Z"))).toBe("2026-11");
    expect(saoPauloMonth(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12");
  });

  it("mostra o mês certo no rótulo", () => {
    expect(formatRevenueMonth("2026-11")).toBe("nov/26");
    expect(formatRevenueMonth("2026-10")).toBe("out/26");
    expect(formatRevenueMonth(null)).toBe("");
  });
});

describe("Evolução na ficha do cliente", () => {
  it("compara o inicial com o último mês fechado, incluindo o que o Clínica Ryka enviou", () => {
    const current = pickCurrentRevenue(
      [{ month: "2026-02", revenue: 98323 }, { month: "2026-10", revenue: 90825 }],
      [{ period_month: "2026-10-01", revenue_brl: 90825 }, { period_month: "2026-11-01", revenue_brl: 160745 }, { period_month: "2026-12-01", revenue_brl: 6200 }],
      { current_revenue: 90825, current_revenue_month: "2026-10" },
      "2026-12",
    );
    expect(current).toEqual({ revenue: 160745, month: "2026-11" });
    expect(Math.round(revenueGrowthPct(98323, current.revenue) as number)).toBe(63);
  });

  it("não calcula evolução sem faturamento inicial ou atual", () => {
    expect(revenueGrowthPct(null, 160745)).toBeNull();
    expect(revenueGrowthPct(98323, null)).toBeNull();
  });
});
