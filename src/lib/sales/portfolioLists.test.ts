import { describe, expect, it } from "vitest";
import type { PortfolioMetrics } from "./payPortfolio";
import { portfolioListView } from "./portfolioLists";

const clinic = (clinic: string, seller: string | null, mrrCents: number, annualMrrCents: number, overdue = false) =>
  ({ dealId: clinic, clinic, seller, kind: annualMrrCents ? "Anual" as const : "Mensal" as const, since: "2026-10-01", mrrCents, annualMrrCents, receivedCents: 0, overdue });
const metrics = {
  activeList: [clinic("A", "Ana", 500000, 300000), clinic("B", "Ana", 250000, 0, true), clinic("C", null, 200000, 200000)],
  cancellations: { lostMrrCents: 250000, list: [{ dealId: "X", clinic: "X", date: "2026-11-05", kind: "Mensal", seller: "Bia", lostMrrCents: 250000, receivedCents: 500000 }] },
} as unknown as PortfolioMetrics;
const names = (key: Parameters<typeof portfolioListView>[1]) => portfolioListView(metrics, key).rows.map(r => `${r.clinic}:${r.mrrCents}`);

describe("listas abertas pelos números do painel de Assinaturas", () => {
  it("adimplentes e em atraso dividem as ativas sem sobra", () => {
    expect(names({ type: "active" })).toEqual(["A:500000", "B:250000", "C:200000"]);
    expect(names({ type: "overdue" })).toEqual(["B:250000"]);
    expect(names({ type: "upToDate" })).toEqual(["A:500000", "C:200000"]);
  });
  it("anual e mensal mostram só a parte da receita de cada tipo", () => {
    expect(names({ type: "annual" })).toEqual(["A:300000", "C:200000"]);
    expect(names({ type: "monthly" })).toEqual(["B:250000", "A:200000"]);
  });
  it("vendedor traz só as clínicas ativas dele, inclusive as sem vendedor", () => {
    expect(names({ type: "seller", seller: "Ana" })).toEqual(["A:500000", "B:250000"]);
    expect(names({ type: "seller", seller: "Sem vendedor" })).toEqual(["C:200000"]);
  });
  it("cancelamentos trazem as saídas do período com a receita perdida", () => {
    const view = portfolioListView(metrics, { type: "cancelled" });
    expect(view.rows.map(r => [r.clinic, r.mrrCents, r.detail])).toEqual([["X", 250000, "saiu em 05/11/2026 · Mensal · Bia"]]);
    expect(view.tone).toBe("loss");
  });
});
