import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { latestRevenueMonth, parseCurrencyInput } from "./clientRevenue";

describe("faturamento informado pela equipe", () => {
  it("lê valores digitados em reais", () => {
    expect(parseCurrencyInput("38.810,50")).toBe(38810.5);
    expect(parseCurrencyInput("")).toBeNull();
  });
  it("o faturamento atual é o do mês mais recente informado", () => {
    expect(latestRevenueMonth([{ month: "2026-10", revenue: 100 }, { month: "2026-11", revenue: "200" }], null, "2026-11")).toEqual({ month: "2026-11", revenue: 200 });
    expect(latestRevenueMonth([], null, "2026-11")).toBeNull();
  });
  it("mantém o mês atual antigo da ficha, menos quando foi ele o removido", () => {
    const current = { current_revenue: 900, current_revenue_month: "2026-12" };
    expect(latestRevenueMonth([{ month: "2026-10", revenue: 100 }], current, "2026-10")).toEqual({ month: "2026-12", revenue: 900 });
    expect(latestRevenueMonth([{ month: "2026-10", revenue: 100 }], current, "2026-12")).toEqual({ month: "2026-10", revenue: 100 });
  });
});
