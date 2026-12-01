/**
 * "Fat. Atual" da lista de clientes: último mês FECHADO com valor, juntando o que a
 * equipe informou (client_revenue_history) e o que o Clínica Ryka enviou
 * (client_ryka_stats). Mesma regra de resolveClinicRevenue: o valor da equipe
 * permanece e o do Clínica Ryka só vale quando é maior.
 */
export interface CurrentRevenue { revenue: number | null; month: string | null }

const monthKey = (value: unknown): string | null => {
  const key = typeof value === "string" ? value.slice(0, 7) : "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(key) ? key : null;
};
const amount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Mês corrente (YYYY-MM) no calendário de São Paulo. */
export function saoPauloMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

export function pickCurrentRevenue(
  manualRows: { month: unknown; revenue: unknown }[],
  rykaRows: { period_month: unknown; revenue_brl: unknown }[],
  legacy: { current_revenue: unknown; current_revenue_month: unknown },
  currentMonth: string,
): CurrentRevenue {
  const manual = new Map<string, number>();
  for (const row of manualRows) {
    const month = monthKey(row.month);
    const value = amount(row.revenue);
    if (month && value !== null) manual.set(month, value);
  }
  const legacyMonth = monthKey(legacy.current_revenue_month);
  const legacyValue = amount(legacy.current_revenue);
  if (legacyMonth && legacyValue !== null && !manual.has(legacyMonth)) manual.set(legacyMonth, legacyValue);

  const ryka = new Map<string, number>();
  for (const row of rykaRows) {
    const month = monthKey(row.period_month);
    const value = amount(row.revenue_brl);
    // Zero do Clínica Ryka é mês sem entrega, não faturamento zerado.
    if (month && value !== null && value > 0) ryka.set(month, value);
  }

  const latest = [...new Set([...manual.keys(), ...ryka.keys()])].filter(month => month < currentMonth).sort().pop();
  if (!latest) return { revenue: legacyValue, month: legacyMonth };
  const team = manual.get(latest);
  const integration = ryka.get(latest);
  const revenue = team !== undefined && (integration === undefined || team > integration) ? team : (integration as number);
  return { revenue, month: latest };
}
