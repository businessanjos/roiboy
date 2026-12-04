/**
 * Listas abertas ao clicar nos números do painel "Assinaturas": cada lista traz exatamente
 * as clínicas que formam o número clicado, para a soma da janela bater com o cartão.
 */
import { formatBRL, type PortfolioMetrics } from "./payPortfolio";

export type PortfolioListKey =
  | { type: "active" | "overdue" | "upToDate" | "annual" | "monthly" | "cancelled" }
  | { type: "seller"; seller: string };

export interface PortfolioListRow {
  dealId: string;
  clinic: string;
  detail: string;
  /** Receita mensal da linha; negativa (perdida) quando `loss`. */
  mrrCents: number;
  receivedCents: number;
  overdue: boolean;
}
export interface PortfolioListView {
  id: string;
  title: string;
  summary: string;
  tone: "ok" | "risk" | "loss";
  rows: PortfolioListRow[];
}

const NO_SELLER = "Sem vendedor";
const dayBR = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : null);
const count = (n: number) => `${n} ${n === 1 ? "clínica" : "clínicas"}`;

export function portfolioListView(metrics: PortfolioMetrics, key: PortfolioListKey): PortfolioListView {
  if (key.type === "cancelled") {
    const rows = metrics.cancellations.list.map(c => ({
      dealId: c.dealId, clinic: c.clinic, mrrCents: c.lostMrrCents, receivedCents: c.receivedCents, overdue: false,
      detail: [`saiu em ${dayBR(c.date)}`, c.kind, c.seller || NO_SELLER].join(" · "),
    }));
    return {
      id: "cancelled", title: "Clínicas canceladas", tone: "loss", rows,
      summary: `${count(rows.length)} no período · ${formatBRL(metrics.cancellations.lostMrrCents)} de receita mensal perdida`,
    };
  }
  const base = metrics.activeList;
  const pick = (c: (typeof base)[number]) => {
    switch (key.type) {
      case "overdue": return c.overdue ? c.mrrCents : null;
      case "upToDate": return c.overdue ? null : c.mrrCents;
      case "annual": return c.annualMrrCents > 0 ? c.annualMrrCents : null;
      case "monthly": return c.mrrCents - c.annualMrrCents > 0 ? c.mrrCents - c.annualMrrCents : null;
      case "seller": return (c.seller || NO_SELLER) === key.seller ? c.mrrCents : null;
      default: return c.mrrCents;
    }
  };
  const rows = base.flatMap(c => {
    const mrrCents = pick(c);
    if (mrrCents === null) return [];
    const kind = key.type === "annual" ? "Anual" : key.type === "monthly" ? "Mensal" : c.kind;
    return [{
      dealId: c.dealId, clinic: c.clinic, mrrCents, receivedCents: c.receivedCents, overdue: c.overdue,
      detail: [kind, dayBR(c.since) ? `desde ${dayBR(c.since)}` : null, c.seller || NO_SELLER].filter(Boolean).join(" · "),
    }];
  }).sort((a, b) => b.mrrCents - a.mrrCents || a.clinic.localeCompare(b.clinic, "pt-BR"));
  const total = formatBRL(rows.reduce((s, r) => s + r.mrrCents, 0));
  const titles = {
    active: "Clínicas ativas", overdue: "Clínicas em atraso", upToDate: "Clínicas adimplentes",
    annual: "Contratos anuais", monthly: "Assinaturas mensais", seller: key.type === "seller" ? `Clínicas ativas · ${key.seller}` : "",
  };
  return {
    id: key.type, title: titles[key.type], tone: key.type === "overdue" ? "risk" : "ok", rows,
    summary: `${count(rows.length)} · ${total} ${key.type === "overdue" ? "de receita mensal em risco" : "de receita mensal"}`,
  };
}
