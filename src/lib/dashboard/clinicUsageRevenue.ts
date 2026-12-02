import { clinicUsageLevel, hasRecentClinicActivity, type ClinicUsageInfo, type ClinicUsageLevel } from "@/lib/ryka/clinicUsage";

/** Métricas de uso do Clínica Ryka × faturamento do Dashboard (somente leitura). */
export const USAGE_LEVELS: ClinicUsageLevel[] = ["em_uso", "atencao", "parada", "sem_uso", "sem_acesso"];
export const USAGE_LEVEL_LABEL: Record<ClinicUsageLevel, string> = {
  em_uso: "Em uso",
  atencao: "Atenção (15 a 30 dias)",
  parada: "Parada (mais de 30 dias)",
  sem_uso: "Sem uso (nunca entrou)",
  sem_acesso: "Sem acesso liberado",
};

export interface UsageRevenueInput {
  clients: { id: string; full_name: string }[];
  usageById: Map<string, ClinicUsageInfo>;
  manual: { client_id: string; month: string; revenue: unknown }[];
  ryka: { client_id: string; period_month: string; revenue_brl: unknown; goal: unknown }[];
  goalOverrides: { client_id: string; month: string; goal_amount: unknown }[];
  initialById: Map<string, number | null>;
  /** Meses YYYY-MM, inclusivos. */
  from: string;
  to: string;
  currentMonth: string;
  now?: number;
}

export interface UsageGroup {
  level: ClinicUsageLevel;
  clients: { id: string; full_name: string }[];
  withRevenue: number;
  missing: number;
  total: number;
  /** Média por cliente por mês, só sobre meses com valor. */
  monthlyAvg: number | null;
  goalsSet: number;
  goalsHit: number;
  medianGrowth: number | null;
}

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** O mês em andamento fica fora das médias, a menos que o período seja só ele. */
export function closedRange(from: string, to: string, currentMonth: string) {
  if (to >= currentMonth && from < currentMonth) {
    const [y, m] = currentMonth.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    return { from, to: `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}` };
  }
  return { from, to };
}

export function buildUsageRevenue(input: UsageRevenueInput) {
  const { from, to } = closedRange(input.from, input.to, input.currentMonth);
  const inRange = (month: string) => month >= from && month <= to;
  const scope = new Set(input.clients.map(c => c.id));

  // cliente → mês → { manual, ryka, meta }
  const months = new Map<string, Map<string, { manual: number | null; ryka: number | null; goal: number | null; override: number | null }>>();
  const cell = (clientId: string, month: string) => {
    let byMonth = months.get(clientId);
    if (!byMonth) months.set(clientId, (byMonth = new Map()));
    let entry = byMonth.get(month);
    if (!entry) byMonth.set(month, (entry = { manual: null, ryka: null, goal: null, override: null }));
    return entry;
  };
  for (const row of input.manual) {
    const month = String(row.month).slice(0, 7);
    if (scope.has(row.client_id) && inRange(month)) cell(row.client_id, month).manual = num(row.revenue);
  }
  for (const row of input.ryka) {
    const month = String(row.period_month).slice(0, 7);
    if (!scope.has(row.client_id) || !inRange(month)) continue;
    const entry = cell(row.client_id, month);
    const revenue = num(row.revenue_brl);
    entry.ryka = revenue !== null && revenue > 0 ? revenue : null;
    entry.goal = num(row.goal);
  }
  for (const row of input.goalOverrides) {
    const month = String(row.month).slice(0, 7);
    if (scope.has(row.client_id) && inRange(month)) cell(row.client_id, month).override = num(row.goal_amount);
  }

  const groups = new Map<ClinicUsageLevel, UsageGroup & { growth: number[]; valued: number; clientAvgSum: number }>(
    USAGE_LEVELS.map(level => [level, { level, clients: [], withRevenue: 0, missing: 0, total: 0, monthlyAvg: null, goalsSet: 0, goalsHit: 0, medianGrowth: null, growth: [], valued: 0, clientAvgSum: 0 }]),
  );
  for (const client of input.clients) {
    const group = groups.get(clinicUsageLevel(input.usageById.get(client.id), input.now))!;
    group.clients.push(client);
    let sum = 0;
    let valued = 0;
    let latest: { month: string; revenue: number } | null = null;
    for (const [month, entry] of months.get(client.id) ?? []) {
      // Valor da equipe permanece; o do Clínica Ryka só vale quando é maior.
      const revenue = entry.manual !== null && (entry.ryka === null || entry.manual > entry.ryka) ? entry.manual : entry.ryka;
      const goal = entry.override ?? entry.goal;
      if (goal !== null && goal > 0) {
        group.goalsSet += 1;
        if ((revenue ?? 0) >= goal) group.goalsHit += 1;
      }
      if (revenue === null || revenue <= 0) continue;
      sum += revenue;
      valued += 1;
      if (!latest || month > latest.month) latest = { month, revenue };
    }
    if (valued === 0) { group.missing += 1; continue; }
    group.withRevenue += 1;
    group.total += sum;
    group.valued += valued;
    group.clientAvgSum += sum / valued;
    const initial = input.initialById.get(client.id);
    if (latest && initial && initial > 0) group.growth.push((latest.revenue - initial) / initial);
  }

  const list: UsageGroup[] = [];
  let atRiskMonthly = 0;
  for (const level of USAGE_LEVELS) {
    const { growth, valued, clientAvgSum, ...group } = groups.get(level)!;
    group.monthlyAvg = valued > 0 ? group.total / valued : null;
    group.medianGrowth = median(growth);
    if (level === "atencao" || level === "parada") atRiskMonthly += clientAvgSum;
    if (group.clients.length > 0) list.push(group);
  }
  const goalsSet = list.reduce((acc, g) => acc + g.goalsSet, 0);
  const goalsHit = list.reduce((acc, g) => acc + g.goalsHit, 0);
  return { groups: list, atRiskMonthly, goalsSet, goalsHit, from, to };
}

export interface UsageTrendRow { client_id: string; snapshot_date: string; last_login_at: string | null; leads_30d?: number | null; appointments_30d?: number | null; consultations_30d?: number | null; active_users_30d?: number | null }

/** Quantas clínicas do recorte estavam em uso (acesso nos 14 dias anteriores ou movimentação recente) em cada dia registrado. */
export function usageTrend(rows: UsageTrendRow[], clientIds: Set<string>) {
  const byDay = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!clientIds.has(row.client_id)) continue;
    const day = String(row.snapshot_date).slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, new Set());
    if (hasRecentClinicActivity({ leads30d: row.leads_30d, appointments30d: row.appointments_30d, consultations30d: row.consultations_30d, activeUsers30d: row.active_users_30d })) { byDay.get(day)!.add(row.client_id); continue; }
    if (!row.last_login_at) continue;
    const gap = (Date.parse(`${day}T23:59:59-03:00`) - Date.parse(row.last_login_at)) / 86_400_000;
    if (Number.isFinite(gap) && gap < 15) byDay.get(day)!.add(row.client_id);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, set]) => ({ day, label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, using: set.size }));
}
