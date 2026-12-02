/** Apresentação da aba Comissões (Assinaturas do CR): rótulos, filtros e somas. Nenhuma regra de cálculo mora aqui. */
import { COMMISSION_METHOD_LABEL, CR_COMMISSION_START, type CommissionAssignment, type CommissionMethod, type InstallmentCheck, type InstallmentStatus } from "../../../supabase/functions/_shared/crCommission";
import type { CommissionEntryRow, CommissionPeriodRow, CommissionStatus } from "@/hooks/useCrCommissions";

export { COMMISSION_METHOD_LABEL, CR_COMMISSION_START };
export const STATUS_LABEL: Record<CommissionStatus, string> = {
  arquivado: "Arquivado", em_apuracao: "Em apuração", aprovada: "Aprovada", paga: "Paga", conciliada: "Conciliada",
};
export const STATUS_ORDER: CommissionStatus[] = ["em_apuracao", "aprovada", "paga", "conciliada"];
export const isPaidStatus = (s: CommissionStatus) => s === "paga" || s === "conciliada";

export interface CommissionFilters {
  /** "todos" = todo o período apurado (a partir de novembro/2026). */
  month: string; recipient: string; type: "todos" | "interno" | "externo"; method: "todas" | CommissionMethod; status: "todas" | CommissionStatus;
}
const inMonth = (month: string, f: CommissionFilters) => month >= CR_COMMISSION_START && (f.month === "todos" || month === f.month);
const matchWho = (row: { recipient_key: string; is_external: boolean }, f: CommissionFilters) =>
  (f.recipient === "todos" || row.recipient_key === f.recipient) && (f.type === "todos" || (f.type === "externo") === row.is_external);

export function filterPeriods(periods: CommissionPeriodRow[], f: CommissionFilters) {
  return periods.filter(p => inMonth(p.month, f) && matchWho(p, f) && (f.status === "todas" || p.status === f.status));
}
export function filterEntries(entries: CommissionEntryRow[], periods: CommissionPeriodRow[], f: CommissionFilters) {
  const status = new Map(periods.map(p => [`${p.recipient_key}|${p.month}`, p.status]));
  return entries
    .map(e => ({ ...e, status: status.get(`${e.recipient_key}|${e.competence_month}`) ?? ("em_apuracao" as CommissionStatus) }))
    .filter(e => inMonth(e.competence_month, f) && matchWho(e, f)
      && (f.method === "todas" || e.payment_method === f.method) && (f.status === "todas" || e.status === f.status));
}
export function commissionTotals(periods: CommissionPeriodRow[]) {
  const sum = (rows: CommissionPeriodRow[], pick: (p: CommissionPeriodRow) => number) => rows.reduce((s, p) => s + pick(p), 0);
  return {
    commissionCents: sum(periods, p => p.commission_cents),
    baseCents: sum(periods, p => p.base_cents),
    toPayCents: sum(periods.filter(p => !isPaidStatus(p.status)), p => p.commission_cents),
    paidCents: sum(periods.filter(p => isPaidStatus(p.status)), p => p.commission_cents),
  };
}
/** Uma linha por vendedor; com vários meses, mostra os ativos e a faixa do mês mais recente. */
export function sellerRows(periods: CommissionPeriodRow[]) {
  const map = new Map<string, { key: string; name: string; external: boolean; latest: CommissionPeriodRow; periods: CommissionPeriodRow[]; baseCents: number; commissionCents: number }>();
  for (const p of periods) {
    const row = map.get(p.recipient_key) ?? { key: p.recipient_key, name: p.recipient_name, external: p.is_external, latest: p, periods: [], baseCents: 0, commissionCents: 0 };
    row.periods.push(p);
    row.baseCents += p.base_cents;
    row.commissionCents += p.commission_cents;
    if (p.month > row.latest.month) { row.latest = p; row.name = p.recipient_name; }
    map.set(p.recipient_key, row);
  }
  return [...map.values()].sort((a, b) => b.commissionCents - a.commissionCents || a.name.localeCompare(b.name));
}
export function byMethod(entries: CommissionEntryRow[]) {
  const map = new Map<CommissionMethod, { method: CommissionMethod; baseCents: number; commissionCents: number }>();
  for (const e of entries) {
    const row = map.get(e.payment_method) ?? { method: e.payment_method, baseCents: 0, commissionCents: 0 };
    row.baseCents += e.base_cents; row.commissionCents += e.commission_cents;
    map.set(e.payment_method, row);
  }
  return [...map.values()].sort((a, b) => b.commissionCents - a.commissionCents);
}
export const formatRate = (rate: number) => `${Number(rate).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** Pesquisa apenas na lista já autorizada, sem alterar a apuração. */
export function searchCommissionEntries<T extends { clinic_name: string; recipient_name: string }>(entries: T[], query: string): T[] {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return entries.filter(entry => {
    const text = normalize(`${entry.clinic_name} ${entry.recipient_name}`);
    return words.every(word => text.includes(word));
  });
}

export const INSTALLMENT_LABEL: Record<InstallmentStatus, string> = { paga: "Paga", a_vencer: "A vencer", em_atraso: "Em atraso", cancelada: "Cancelada" };
export const INSTALLMENT_ORDER: InstallmentStatus[] = ["paga", "a_vencer", "em_atraso", "cancelada"];
/** Vínculos de recebedor no formato que o cálculo usa, para a conferência atribuir cada parcela a quem recebe a comissão. */
export function assignmentMap(assignments: { deal_id: string; external_seller_id: string | null; payment_method: string | null }[], sellers: { id: string; name: string }[]) {
  const names = new Map(sellers.map(s => [s.id, s.name]));
  const map: Record<string, CommissionAssignment> = {};
  for (const a of assignments) {
    const name = a.external_seller_id ? names.get(a.external_seller_id) : undefined;
    map[a.deal_id] = { recipient: name ? { id: a.external_seller_id as string, name } : null, method: a.payment_method };
  }
  return map;
}
/** Parcelas do período e do vendedor escolhidos na aba; "todo o período" vai de novembro/2026 até o mês atual. */
export function filterInstallments(rows: InstallmentCheck[], f: Pick<CommissionFilters, "month" | "recipient" | "type">, currentMonth: string) {
  return rows.filter(r => {
    const month = r.day.slice(0, 7);
    return month >= CR_COMMISSION_START && (f.month === "todos" ? month <= currentMonth : month === f.month)
      && (f.recipient === "todos" || r.recipientKey === f.recipient) && (f.type === "todos" || (f.type === "externo") === r.isExternal);
  });
}
