import { describe, expect, it } from "vitest";
import { CR_COMMISSION_START, buildCommission, commissionRate, listInstallments, nextCommissionTier, resolveMethod, type CommissionEntry } from "../../../supabase/functions/_shared/crCommission";
import type { PayPortfolio, PortfolioClinic, PortfolioContract } from "../../../supabase/functions/_shared/rykaPayPortfolio";

const TODAY = "2026-12-02";
const inv = (id: string, day: string, cents: number, situation = "pago") => ({ id, amountCents: cents, dueDate: day, paidAt: situation === "pago" ? day : null, situation });
const monthly = (id: string, invoices: ReturnType<typeof inv>[], over: Partial<PortfolioContract> = {}): PortfolioContract => ({
  id, kind: "mensal", source: "rykapay", status: "ativa", active: true, cycleCents: 250000, totalCents: null,
  startedOn: invoices[0].dueDate, nextChargeOn: null, canceledAt: null, productName: "CR", invoices, ...over,
});
const annual = (id: string, invoices: ReturnType<typeof inv>[], total: number, over: Partial<PortfolioContract> = {}): PortfolioContract => ({
  id, kind: "anual", source: "rykapay", status: "paga", active: true, cycleCents: null, totalCents: total,
  startedOn: invoices[0].dueDate, nextChargeOn: null, canceledAt: null, productName: "CR anual", invoices, ...over,
});
const clinic = (dealId: string, seller: string | null, contracts: PortfolioContract[]): PortfolioClinic =>
  ({ dealId, name: `Clínica ${dealId}`, sellerId: seller, sellerName: seller, wonAt: null, state: "found", contracts });
const portfolio = (clinics: PortfolioClinic[], partial = false): PayPortfolio => ({ generatedAt: `${TODAY}T12:00:00Z`, partial, clinics });
const many = (seller: string, count: number, prefix = "c") =>
  Array.from({ length: count }, (_, i) => clinic(`${prefix}${i}`, seller, [monthly(`${prefix}${i}`, [inv(`${prefix}${i}-1`, "2026-11-10", 250000)])]));

describe("comissão das assinaturas do CR", () => {
  it("faixa do vendedor: 0 a 20 ativos = 3%, 21 a 40 = 4%, 41 ou mais = 5%", () => {
    expect([0, 20, 21, 40, 41, 90].map(n => commissionRate(n))).toEqual([3, 3, 4, 4, 5, 5]);
    expect(nextCommissionTier(18)).toEqual({ rate: 4, missing: 3 });
    expect(nextCommissionTier(41)).toBeNull();
  });

  it("vendedor externo: 0 a 20 ativos = 5%, 21 a 40 = 7%, 41 ou mais = 10%", () => {
    expect([0, 20, 21, 40, 41, 90].map(n => commissionRate(n, true))).toEqual([5, 5, 7, 7, 10, 10]);
    expect(nextCommissionTier(18, true)).toEqual({ rate: 7, missing: 3 });
    const assignments = { b0: { recipient: { id: "x1", name: "Parceira" } } };
    const { periods, entries } = buildCommission({ portfolio: portfolio(many("Ever", 2, "b")), today: TODAY, assignments });
    expect(periods.find(p => p.recipientKey === "ext:x1" && p.month === "2026-11")).toMatchObject({ isExternal: true, ratePercent: 5, commissionCents: 12500 });
    expect(entries.find(e => e.recipientKey === "ext:x1")).toMatchObject({ ratePercent: 5, commissionCents: 12500 });
    // A venda que ficou com o vendedor da equipe continua na faixa interna.
    expect(entries.find(e => e.recipientName === "Ever")).toMatchObject({ ratePercent: 3, commissionCents: 7500 });
  });

  it("cobrança do dia 1º conta no mês registrado pelo pagamento, mesmo sendo noite do dia anterior em Brasília", () => {
    const late = { id: "p1", amountCents: 250000, dueDate: null, paidAt: "2026-12-01T02:41:12.000Z", situation: "pago" };
    const { entries } = buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [monthly("m1", [late], { startedOn: "2026-10-01" })])]), today: TODAY });
    expect(entries.map(e => [e.competenceMonth, e.paidOn])).toEqual([["2026-12", "2026-12-01"]]);
  });

  it("cada vendedor tem a própria faixa e a taxa vale para tudo o que recebeu no mês", () => {
    const { periods, entries } = buildCommission({ portfolio: portfolio([...many("Ana", 21, "a"), ...many("Bia", 2, "b")]), today: TODAY });
    const ana = periods.find(p => p.recipientName === "Ana" && p.month === "2026-11")!;
    const bia = periods.find(p => p.recipientName === "Bia" && p.month === "2026-11")!;
    expect(ana).toMatchObject({ activeClinics: 21, ratePercent: 4, baseCents: 21 * 250000, commissionCents: 21 * 10000 });
    expect(bia).toMatchObject({ activeClinics: 2, ratePercent: 3, baseCents: 500000, commissionCents: 15000 });
    expect(entries.filter(e => e.recipientName === "Ana").every(e => e.ratePercent === 4)).toBe(true);
  });

  it("Pix recebe a comissão inteira de uma vez, sobre o total da venda", () => {
    const sale = annual("s1", [inv("p1", "2026-11-05", 1000000), inv("p2", "2026-12-05", 1000000, "pendente")], 3000000, { paymentMethod: "pix" });
    const { entries } = buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [sale])]), today: TODAY });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "pix_integral", competenceMonth: "2026-11", baseCents: 3000000, commissionCents: 90000, paymentMethod: "pix" });
  });

  it("cartão e boleto acompanham cada pagamento recebido, mês a mês", () => {
    const card = annual("s1", [inv("p1", "2026-11-05", 300000), inv("p2", "2026-12-01", 300000), inv("p3", "2027-01-05", 300000, "pendente")], 3600000);
    const { entries } = buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [card])]), today: TODAY, dealMethods: { d1: "cartao_credito" } });
    expect(entries.map(e => [e.competenceMonth, e.baseCents, e.commissionCents, e.paymentMethod])).toEqual([
      ["2026-11", 300000, 9000, "cartao"], ["2026-12", 300000, 9000, "cartao"],
    ]);
    expect(resolveMethod({ kind: "anual", source: "rykapay" })).toEqual({ method: "boleto", source: "padrao" });
    expect(resolveMethod({ kind: "mensal", source: "rykapay", provider: "link_pagamento" }).method).toBe("cartao_recorrencia");
    expect(resolveMethod({ kind: "anual", source: "rykapay", provider: "pix", override: "boleto" })).toEqual({ method: "boleto", source: "gestao" });
  });

  it("cartão parcelado quitado no dia da compra traz só a parcela do mês, não todas", () => {
    const paidUpFront = (id: string, due: string) => ({ id, amountCents: 250000, dueDate: due, paidAt: "2026-11-13", situation: "pago" });
    const sale = annual("s1", [paidUpFront("p1", "2026-11-13"), paidUpFront("p2", "2026-12-13"), paidUpFront("p3", "2027-01-13")], 3000000);
    const input = { portfolio: portfolio([clinic("d1", "Ana", [sale])]), dealMethods: { d1: "cartao_credito" } };
    const now = buildCommission({ ...input, today: TODAY }).entries;
    expect(now.map(e => [e.competenceMonth, e.paidOn, e.baseCents])).toEqual([["2026-11", "2026-11-13", 250000]]);
    const later = buildCommission({ ...input, today: "2026-12-13" }).entries;
    expect(later.map(e => e.competenceMonth)).toEqual(["2026-11", "2026-12"]);
  });

  it("conferência com o RykaPay diz, parcela a parcela, se foi paga, está a vencer, em atraso ou cancelada", () => {
    const sale = annual("s1", [
      inv("p1", "2026-11-05", 300000), inv("p2", "2026-11-20", 300000, "pendente"),
      inv("p3", "2026-12-20", 300000, "pendente"), inv("p4", "2026-11-25", 300000, "cancelado"),
    ], 1200000);
    const rows = listInstallments({ portfolio: portfolio([clinic("d1", "Ana", [sale])]), today: TODAY });
    expect(rows.map(r => [r.key.split(":").pop(), r.day, r.status])).toEqual([
      ["p1", "2026-11-05", "paga"], ["p2", "2026-11-20", "em_atraso"], ["p4", "2026-11-25", "cancelada"], ["p3", "2026-12-20", "a_vencer"],
    ]);
    expect(rows[0]).toMatchObject({ recipientKey: "user:Ana", clinicName: "Clínica d1", amountCents: 300000, paidOn: "2026-11-05" });
  });

  it("na conferência, cartão quitado no dia da compra aparece pago na parcela de cada mês", () => {
    const paidUpFront = (id: string, due: string) => ({ id, amountCents: 250000, dueDate: due, paidAt: "2026-11-13", situation: "pago" });
    const sale = annual("s1", [paidUpFront("p1", "2026-11-13"), paidUpFront("p2", "2026-12-13")], 500000);
    const rows = listInstallments({ portfolio: portfolio([clinic("d1", "Ana", [sale])]), today: TODAY });
    expect(rows.map(r => [r.day, r.paidOn, r.status])).toEqual([["2026-11-13", "2026-11-13", "paga"], ["2026-12-13", "2026-11-13", "paga"]]);
  });

  it(`meses antes de ${CR_COMMISSION_START} ficam arquivados`, () => {
    const c = monthly("m1", [inv("i1", "2026-10-10", 250000), inv("i2", "2026-11-10", 250000)]);
    const { periods } = buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [c])]), today: TODAY });
    expect(periods.map(p => [p.month, p.status])).toEqual([["2026-10", "arquivado"], ["2026-11", "em_apuracao"], ["2026-12", "em_apuracao"]]);
  });

  it("venda vinculada a um recebedor externo sai da comissão e dos ativos do vendedor do negócio", () => {
    const clinics = many("Ever", 21);
    const assignments = { c0: { recipient: { id: "x1", name: "Parceiro Sul" } } };
    const { periods } = buildCommission({ portfolio: portfolio(clinics), today: TODAY, assignments });
    const ever = periods.find(p => p.recipientKey === "user:Ever" && p.month === "2026-11")!;
    const ext = periods.find(p => p.recipientKey === "ext:x1" && p.month === "2026-11")!;
    expect(ever).toMatchObject({ activeClinics: 20, ratePercent: 3, baseCents: 20 * 250000 });
    expect(ext).toMatchObject({ isExternal: true, recipientName: "Parceiro Sul", activeClinics: 1, ratePercent: 5, baseCents: 250000 });
  });

  it("não duplica lançamentos e não recalcula mês aprovado; o que chega depois entra no mês seguinte", () => {
    const c = monthly("m1", [inv("i1", "2026-11-10", 250000), inv("i2", "2026-11-28", 250000), inv("i3", "2026-12-01", 250000)]);
    const book = portfolio([clinic("d1", "Ana", [c])]);
    const first = buildCommission({ portfolio: book, today: TODAY });
    expect(new Set(first.entries.map(e => e.chargeKey)).size).toBe(3);
    const frozenEntries = first.entries.filter(e => e.chargeKey.endsWith(":i1"));
    const again = buildCommission({ portfolio: book, today: TODAY, frozenPeriods: ["user:Ana|2026-11"], frozenEntries });
    expect(again.periods.some(p => p.month === "2026-11")).toBe(false);
    expect(again.entries.map(e => [e.chargeKey.split(":").pop(), e.competenceMonth])).toEqual([["i2", "2026-12"], ["i3", "2026-12"]]);
  });

  it("estorno depois do mês fechado vira lançamento negativo; leitura incompleta não estorna nada", () => {
    const frozen: CommissionEntry = {
      chargeKey: "rykapay:m1:i1", recipientKey: "user:Ana", recipientName: "Ana", isExternal: false, competenceMonth: "2026-11", paidOn: "2026-11-10",
      dealId: "d1", clinicName: "Clínica d1", contractKind: "mensal", paymentMethod: "cartao_recorrencia", methodSource: "padrao", kind: "pagamento",
      baseCents: 250000, ratePercent: 3, commissionCents: 7500,
    };
    const c = monthly("m1", [inv("i1", "2026-11-10", 250000, "cancelado")], { active: false });
    const args = { today: TODAY, frozenPeriods: ["user:Ana|2026-11"], frozenEntries: [frozen] };
    const done = buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [c])]), ...args });
    expect(done.entries).toEqual([expect.objectContaining({ chargeKey: "rykapay:m1:i1:estorno", kind: "estorno", competenceMonth: "2026-12", baseCents: -250000, commissionCents: -7500 })]);
    expect(buildCommission({ portfolio: portfolio([clinic("d1", "Ana", [c])], true), ...args }).entries).toEqual([]);
  });

  it("valor corrigido pelo administrador muda só aquele lançamento em mês aberto; mês fechado não muda", () => {
    const book = portfolio([clinic("d1", "Ana", [monthly("m1", [inv("i1", "2026-11-10", 250000)])]), clinic("d2", "Ana", [monthly("m2", [inv("i2", "2026-11-12", 250000)])])]);
    const baseOverrides = { "rykapay:m1:i1": 150000 };
    const open = buildCommission({ portfolio: book, today: TODAY, baseOverrides });
    expect(open.entries.map(e => [e.chargeKey, e.baseCents, e.ratePercent, e.commissionCents])).toEqual([["rykapay:m1:i1", 150000, 3, 4500], ["rykapay:m2:i2", 250000, 3, 7500]]);
    expect(open.periods.find(p => p.month === "2026-11")).toMatchObject({ activeClinics: 2, baseCents: 400000, commissionCents: 12000 });
    const frozenEntries = buildCommission({ portfolio: book, today: TODAY }).entries;
    const closed = buildCommission({ portfolio: book, today: TODAY, baseOverrides, frozenPeriods: ["user:Ana|2026-11"], frozenEntries });
    expect(closed.entries).toEqual([]);
  });
});
