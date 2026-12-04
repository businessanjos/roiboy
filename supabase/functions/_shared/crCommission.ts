// Commission on Clínica Ryka subscription receipts (Vendas > Assinaturas > Comissões).
// Pure: shared by the `cr-commission-sync` edge function and by the ROY presentation/tests.
import { addMonths, isLiveOn, monthEnd, payDay, receiptDay, type PayPortfolio, type PortfolioClinic, type PortfolioContract } from "./rykaPayPortfolio.ts";

/** Months before this one are kept as archive (read-only, out of the amounts to pay). */
export const CR_COMMISSION_START = "2026-11";
/** Each seller's own tier, by the number of active clinics; the rate applies to everything received in the month. */
export const CR_COMMISSION_TIERS = [
  { from: 0, to: 20, rate: 3 },
  { from: 21, to: 40, rate: 4 },
  { from: 41, to: null as number | null, rate: 5 },
];
/** External sellers (payment-only names) use the same clinic ranges with their own rates. */
export const CR_EXTERNAL_COMMISSION_TIERS = [
  { from: 0, to: 20, rate: 5 },
  { from: 21, to: 40, rate: 7 },
  { from: 41, to: null as number | null, rate: 10 },
];
export const commissionTiers = (external = false) => external ? CR_EXTERNAL_COMMISSION_TIERS : CR_COMMISSION_TIERS;
export function commissionRate(activeClinics: number, external = false): number {
  const n = Math.max(0, Math.floor(activeClinics));
  const tiers = commissionTiers(external);
  return (tiers.find(t => n >= t.from && (t.to === null || n <= t.to)) ?? tiers[0]).rate;
}
/** Next tier and how many active clinics are missing to reach it; null at the top tier. */
export function nextCommissionTier(activeClinics: number, external = false): { rate: number; missing: number } | null {
  const next = commissionTiers(external).find(t => t.from > Math.max(0, Math.floor(activeClinics)));
  return next ? { rate: next.rate, missing: next.from - Math.max(0, Math.floor(activeClinics)) } : null;
}

export type CommissionMethod = "pix" | "cartao" | "cartao_recorrencia" | "boleto";
export type MethodSource = "gestao" | "rykapay" | "negocio" | "padrao";
export const COMMISSION_METHODS: CommissionMethod[] = ["pix", "cartao", "cartao_recorrencia", "boleto"];
export const COMMISSION_METHOD_LABEL: Record<CommissionMethod, string> = {
  pix: "Pix", cartao: "Cartão", cartao_recorrencia: "Cartão recorrência", boleto: "Boleto",
};
const isMethod = (v: unknown): v is CommissionMethod => typeof v === "string" && (COMMISSION_METHODS as string[]).includes(v);

/** Provider word → method. A generic payment link says nothing about the method, so it stays unknown. */
export function methodFromProvider(word: string | null | undefined): CommissionMethod | null {
  const w = (word ?? "").toLowerCase();
  if (!w) return null;
  if (w.includes("pix")) return "pix";
  if (w.includes("boleto")) return "boleto";
  if (w.includes("recorr")) return "cartao_recorrencia";
  if (/cart|credit|card/.test(w)) return "cartao";
  return null;
}
/** Saved value of the deal field "Forma da Pagamento"; combined options (Pix + cartão…) are not a single method. */
export function methodFromDealField(value: string | null | undefined): CommissionMethod | null {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "pix") return "pix";
  if (v === "cartao_recorrencia") return "cartao_recorrencia";
  if (v === "cartao_credito") return "cartao";
  if (v === "boleto" || v === "boleto_parcelado") return "boleto";
  return null;
}
export function resolveMethod(input: {
  override?: string | null; provider?: string | null; dealField?: string | null;
  kind: PortfolioContract["kind"]; source: PortfolioContract["source"];
}): { method: CommissionMethod; source: MethodSource } {
  if (isMethod(input.override)) return { method: input.override, source: "gestao" };
  const provider = methodFromProvider(input.provider);
  if (provider) return { method: provider, source: "rykapay" };
  const deal = methodFromDealField(input.dealField);
  if (deal) return { method: deal, source: "negocio" };
  // Monthly subscriptions and the Stripe legacy are charged on a card; older one-off sales with no record were boleto.
  return { method: input.source === "stripe_legacy" || input.kind === "mensal" ? "cartao_recorrencia" : "boleto", source: "padrao" };
}

export type CommissionRecipient = { key: string; name: string; external: boolean };
export type CommissionAssignment = { recipient?: { id: string; name: string } | null; method?: string | null };
export type CommissionEntry = {
  chargeKey: string; recipientKey: string; recipientName: string; isExternal: boolean;
  competenceMonth: string; paidOn: string | null; dealId: string | null; clinicName: string; contractKind: string | null;
  paymentMethod: CommissionMethod; methodSource: MethodSource; kind: "pagamento" | "pix_integral" | "estorno";
  baseCents: number; ratePercent: number; commissionCents: number;
};
export type CommissionPeriod = {
  recipientKey: string; recipientName: string; isExternal: boolean; month: string;
  activeClinics: number; ratePercent: number; baseCents: number; commissionCents: number;
  status: "arquivado" | "em_apuracao";
};
export const NO_SELLER: CommissionRecipient = { key: "none", name: "Sem vendedor", external: false };

/** Who earns the commission of a clinic: the linked external name, otherwise the deal's seller. */
export function recipientOf(clinic: Pick<PortfolioClinic, "dealId" | "sellerId" | "sellerName">, assignments: Record<string, CommissionAssignment | undefined>): CommissionRecipient {
  const linked = assignments[clinic.dealId]?.recipient;
  if (linked) return { key: `ext:${linked.id}`, name: linked.name, external: true };
  if (clinic.sellerId) return { key: `user:${clinic.sellerId}`, name: clinic.sellerName?.trim() || "Vendedor", external: false };
  return NO_SELLER;
}
const commissionOf = (baseCents: number, rate: number) => Math.round((baseCents * rate) / 100);
const periodId = (recipientKey: string, month: string) => `${recipientKey}|${month}`;
const contractPrefix = (c: PortfolioContract) => `${c.source}:${c.id}:`;

/**
 * Paid charges of a contract, oldest first, with the day each one counts on (the provider's recorded day).
 * A sale split on the card is marked paid in full on the purchase day: each instalment then counts on its own due date.
 */
function paidCharges(contract: PortfolioContract) {
  const paid = contract.invoices
    .flatMap(f => { const paidDay = f.situation === "pago" ? receiptDay(f.paidAt) ?? payDay(f.dueDate) : null; return paidDay ? [{ f, paidDay }] : []; })
    .sort((a, b) => a.paidDay.localeCompare(b.paidDay));
  const sameDay = new Map<string, number>();
  for (const { paidDay } of paid) sameDay.set(paidDay, (sameDay.get(paidDay) ?? 0) + 1);
  return paid.map(({ f, paidDay }) => {
    const due = payDay(f.dueDate);
    return { f, paidDay, day: (sameDay.get(paidDay) ?? 0) > 1 && due && due > paidDay ? due : paidDay };
  });
}

export type InstallmentStatus = "paga" | "a_vencer" | "em_atraso" | "cancelada";
export type InstallmentCheck = {
  key: string; dealId: string; clinicName: string; recipientKey: string; recipientName: string; isExternal: boolean;
  contractKind: PortfolioContract["kind"]; amountCents: number | null; dueDate: string | null; paidOn: string | null;
  /** Day the charge belongs to: the day it counts for commission when paid, otherwise its due date. */
  day: string; status: InstallmentStatus;
};
/**
 * Every charge RykaPay reports for the portfolio with its payment situation, so management can check what was
 * really paid before closing a month. Read-only: it never creates or changes commission entries.
 */
export function listInstallments(input: {
  portfolio: PayPortfolio; today: string; assignments?: Record<string, CommissionAssignment | undefined>;
}): InstallmentCheck[] {
  const rows: InstallmentCheck[] = [];
  for (const clinic of input.portfolio.clinics) {
    const recipient = recipientOf(clinic, input.assignments ?? {});
    for (const contract of clinic.contracts) {
      const paid = new Map(paidCharges(contract).map(p => [p.f.id, p]));
      for (const f of contract.invoices) {
        const hit = paid.get(f.id);
        const due = payDay(f.dueDate);
        const cancelled = f.situation === "cancelado";
        // A charge that is neither paid nor cancelled and has no due date cannot be placed in a month: left out.
        const day = hit ? hit.day : cancelled ? due ?? payDay(f.paidAt) : due;
        if (!day) continue;
        rows.push({
          key: `${contractPrefix(contract)}${f.id}`, dealId: clinic.dealId, clinicName: clinic.name,
          recipientKey: recipient.key, recipientName: recipient.name, isExternal: recipient.external,
          contractKind: contract.kind, amountCents: f.amountCents, dueDate: due, paidOn: hit ? hit.paidDay : null, day,
          status: hit ? "paga" : cancelled ? "cancelada" : day < input.today ? "em_atraso" : "a_vencer",
        });
      }
    }
  }
  return rows.sort((a, b) => a.day.localeCompare(b.day) || a.clinicName.localeCompare(b.clinicName));
}

export function buildCommission(input: {
  portfolio: PayPortfolio;
  /** Today in São Paulo (yyyy-MM-dd). */
  today: string;
  assignments?: Record<string, CommissionAssignment | undefined>;
  /** Saved "Forma da Pagamento" of each deal. */
  dealMethods?: Record<string, string | null | undefined>;
  /** `${recipientKey}|${month}` of months already approved, paid or reconciled: never recomputed. */
  frozenPeriods?: string[];
  /** Entries that live inside those months. */
  frozenEntries?: CommissionEntry[];
  /** Base corrected by an administrator, by charge key. Applies only to months still open; closed months keep what was approved. */
  baseOverrides?: Record<string, number | undefined>;
}): { periods: CommissionPeriod[]; entries: CommissionEntry[] } {
  const { portfolio, today } = input;
  const assignments = input.assignments ?? {};
  const frozenPeriods = new Set(input.frozenPeriods ?? []);
  const frozenEntries = input.frozenEntries ?? [];
  const frozenKeys = new Set(frozenEntries.map(e => e.chargeKey));
  const currentMonth = today.slice(0, 7);
  /** A payment found after its month was closed goes to the next month still open. */
  const openMonth = (recipientKey: string, month: string) => {
    let m = month;
    for (let i = 0; i < 36 && frozenPeriods.has(periodId(recipientKey, m)); i++) m = addMonths(m, 1);
    return m;
  };

  type Draft = Omit<CommissionEntry, "ratePercent" | "commissionCents">;
  const drafts: Draft[] = [];
  const recipients = new Map<string, CommissionRecipient>();
  const paidNow = new Set<string>();
  for (const clinic of portfolio.clinics) {
    const recipient = recipientOf(clinic, assignments);
    recipients.set(recipient.key, recipient);
    for (const contract of clinic.contracts) {
      const prefix = contractPrefix(contract);
      const contractMethod = resolveMethod({
        override: assignments[clinic.dealId]?.method, provider: contract.paymentMethod,
        dealField: input.dealMethods?.[clinic.dealId], kind: contract.kind, source: contract.source,
      });
      const paid = paidCharges(contract);
      for (const { f } of paid) paidNow.add(`${prefix}${f.id}`);
      if (!paid.length) continue;
      paidNow.add(`${prefix}pix`);
      const common = {
        recipientKey: recipient.key, recipientName: recipient.name, isExternal: recipient.external,
        dealId: clinic.dealId, clinicName: clinic.name, contractKind: contract.kind,
      };
      // A contract keeps the way it was already settled in a closed month, so nothing is paid twice.
      const settled = frozenEntries.filter(e => e.chargeKey.startsWith(prefix) && e.kind !== "estorno");
      const wholeSale = settled.length
        ? settled.some(e => e.kind === "pix_integral")
        : contractMethod.method === "pix" && contract.kind !== "mensal";
      if (wholeSale) {
        // Pix: the whole sale at once, in the month of the payment.
        const key = `${prefix}pix`;
        if (frozenKeys.has(key)) continue;
        const charged = contract.invoices.filter(f => f.situation !== "cancelado").reduce((s, f) => s + (f.amountCents ?? 0), 0);
        const month = paid[0].paidDay.slice(0, 7);
        drafts.push({
          ...common, chargeKey: key, competenceMonth: openMonth(recipient.key, month), paidOn: paid[0].paidDay,
          paymentMethod: "pix", methodSource: contractMethod.source, kind: "pix_integral",
          baseCents: contract.totalCents && contract.totalCents > 0 ? contract.totalCents : charged,
        });
        continue;
      }
      // Card and boleto: month by month, following each payment received.
      for (const { f, day } of paid) {
        const key = `${prefix}${f.id}`;
        if (frozenKeys.has(key) || !f.amountCents) continue;
        if (day > today) continue;
        const own = contractMethod.source === "gestao" ? null : methodFromProvider(f.paymentMethod);
        drafts.push({
          ...common, chargeKey: key, competenceMonth: openMonth(recipient.key, day.slice(0, 7)), paidOn: day,
          paymentMethod: own ?? contractMethod.method, methodSource: own ? "rykapay" : contractMethod.source,
          kind: "pagamento", baseCents: f.amountCents,
        });
      }
    }
  }

  // A charge refunded or cancelled after its month was closed comes back as a negative entry in an open month.
  // An incomplete read proves nothing was refunded, so it never creates reversals.
  const reversals: CommissionEntry[] = [];
  if (!portfolio.partial) {
    for (const e of frozenEntries) {
      if (e.kind === "estorno" || paidNow.has(e.chargeKey)) continue;
      const key = `${e.chargeKey}:estorno`;
      if (frozenKeys.has(key)) continue;
      reversals.push({
        ...e, chargeKey: key, kind: "estorno", paidOn: today, competenceMonth: openMonth(e.recipientKey, currentMonth),
        baseCents: -e.baseCents, commissionCents: -e.commissionCents,
      });
      if (!recipients.has(e.recipientKey)) recipients.set(e.recipientKey, { key: e.recipientKey, name: e.recipientName, external: e.isExternal });
    }
  }

  const activeCache = new Map<string, number>();
  const activeOn = (recipientKey: string, month: string) => {
    const id = periodId(recipientKey, month);
    let hit = activeCache.get(id);
    if (hit === undefined) {
      const day = month >= currentMonth ? today : monthEnd(month);
      hit = portfolio.clinics.filter(c => recipientOf(c, assignments).key === recipientKey && c.contracts.some(k => isLiveOn(k, day))).length;
      activeCache.set(id, hit);
    }
    return hit;
  };

  const entries: CommissionEntry[] = drafts.map(d => {
    const rate = commissionRate(activeOn(d.recipientKey, d.competenceMonth), d.isExternal);
    const corrected = input.baseOverrides?.[d.chargeKey];
    const baseCents = typeof corrected === "number" && corrected >= 0 ? corrected : d.baseCents;
    return { ...d, baseCents, ratePercent: rate, commissionCents: commissionOf(baseCents, rate) };
  }).concat(reversals);

  const periods = new Map<string, CommissionPeriod>();
  const periodOf = (recipientKey: string, month: string) => {
    const id = periodId(recipientKey, month);
    let p = periods.get(id);
    if (!p) {
      const who = recipients.get(recipientKey) ?? { key: recipientKey, name: "Vendedor", external: recipientKey.startsWith("ext:") };
      const active = activeOn(recipientKey, month);
      p = {
        recipientKey, recipientName: who.name, isExternal: who.external, month, activeClinics: active,
        ratePercent: commissionRate(active, who.external), baseCents: 0, commissionCents: 0,
        status: month < CR_COMMISSION_START ? "arquivado" : "em_apuracao",
      };
      periods.set(id, p);
    }
    return p;
  };
  for (const e of entries) {
    const p = periodOf(e.recipientKey, e.competenceMonth);
    p.baseCents += e.baseCents;
    p.commissionCents += e.commissionCents;
  }
  // The running month shows every seller with active clinics, even before the first payment of the month.
  for (const r of recipients.values()) {
    if (!frozenPeriods.has(periodId(r.key, currentMonth)) && activeOn(r.key, currentMonth) > 0) periodOf(r.key, currentMonth);
  }
  return {
    periods: [...periods.values()].sort((a, b) => a.month.localeCompare(b.month) || a.recipientName.localeCompare(b.recipientName)),
    entries: entries.sort((a, b) => String(a.paidOn).localeCompare(String(b.paidOn)) || a.chargeKey.localeCompare(b.chargeKey)),
  };
}
