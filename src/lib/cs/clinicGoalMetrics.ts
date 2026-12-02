import { buildRoyZappUrl } from "@/lib/royZappRoutes";

export interface ClinicGoalUnit {
  id: string;
  name: string;
  revenue: number | null;
  goal: number | null;
}

function amount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Only the explicit v1 integration contract supplies goals and units. */
export function readClinicGoalDetails(raw: unknown) {
  const payload = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  if (payload.version !== 1) return { goal: null, units: [] as ClinicGoalUnit[] };
  const units: ClinicGoalUnit[] = [];
  const seen = new Set<string>();
  if (Array.isArray(payload.units)) for (const value of payload.units) {
    if (!value || typeof value !== "object") continue;
    const unit = value as Record<string, unknown>;
    if (typeof unit.id !== "string" || !unit.id || seen.has(unit.id) || typeof unit.name !== "string") continue;
    seen.add(unit.id);
    units.push({ id: unit.id, name: unit.name, revenue: amount(unit.revenue_brl), goal: amount(unit.goal_brl) });
  }
  return { goal: amount(payload.goal_brl), units };
}

export function clinicGoalProgress(revenue: number | null, goal: number | null) {
  if (revenue === null || goal === null || goal <= 0) return { percent: null, remaining: null, exceeded: null, reached: false };
  return { percent: revenue / goal * 100, remaining: Math.max(0, goal - revenue), exceeded: Math.max(0, revenue - goal), reached: revenue >= goal };
}

/** True only when a newer Clínica Ryka delivery arrived after the one already on screen. */
export function clinicGoalsChanged(seen: string | null | undefined, latest: string | null) {
  return seen !== undefined && latest !== null && seen !== latest;
}

export function clinicContactMarker(month: string) {
  return `[meta-clinica:${month}]`;
}

export function clinicContactUrl(clientId: string, name: string, phone: string, conversationId?: string) {
  if (conversationId) return buildRoyZappUrl({ sector: "operacoes", conversation: conversationId });
  return buildRoyZappUrl({ sector: "operacoes", extra: { newPhone: phone.replace(/\D/g, ""), newName: name, clientId } });
}
const CONTACT_MARKER = /\[meta-clinica:(\d{4}-\d{2})\]/;

/** Competência a que um check de meta pertence, lida do marcador gravado no resumo. */
export function readClinicContactMonth(summary: string | null | undefined) {
  return summary?.match(CONTACT_MARKER)?.[1] ?? null;
}

export type ClinicGoalBand = "all" | "reached" | "5" | "10" | "20" | "50" | "far" | "none";

export const CLINIC_GOAL_BANDS: { value: ClinicGoalBand; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "reached", label: "Já bateu" },
  { value: "5", label: "Falta até 5%" },
  { value: "10", label: "Falta até 10%" },
  { value: "20", label: "Falta até 20%" },
  { value: "50", label: "Falta até 50%" },
  { value: "far", label: "Falta mais de 50%" },
  { value: "none", label: "Sem meta" },
];

type GoalProgress = ReturnType<typeof clinicGoalProgress>;

/** Quanto falta, em % da meta, para quem ainda não bateu; null quando bateu ou não há meta. */
export function clinicGoalMissingPercent(progress: GoalProgress) {
  return progress.percent === null || progress.reached ? null : 100 - progress.percent;
}

/** As faixas "falta até X%" são cumulativas: quem falta 3% também aparece em "até 10%". */
export function matchesClinicGoalBand(progress: GoalProgress, band: ClinicGoalBand) {
  if (band === "all") return true;
  if (band === "none") return progress.percent === null;
  if (band === "reached") return progress.reached;
  const missing = clinicGoalMissingPercent(progress);
  if (missing === null) return false;
  return band === "far" ? missing > 50 : missing <= Number(band);
}

/** Ordem padrão: quem está mais perto de bater, depois quem já bateu, por último quem não tem meta. */
export function compareClosestToGoal(a: GoalProgress, b: GoalProgress) {
  const group = (p: GoalProgress) => p.percent === null ? 2 : p.reached ? 1 : 0;
  return group(a) - group(b) || (b.percent ?? 0) - (a.percent ?? 0);
}

export type ClinicRykaAccess = "active" | "inactive" | "unknown" | "none";

/** Situação da clínica no Clínica Ryka, lida da última sincronização; nunca deduzida do provisionamento. */
export function readClinicRykaAccess(provision: { ryka_response?: unknown } | null | undefined): { status: ClinicRykaAccess; lastLoginAt: string | null; activeAt: string | null } {
  if (!provision) return { status: "none", lastLoginAt: null, activeAt: null };
  const raw = provision.ryka_response;
  const response = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const status = response.ryka_status === "active" ? "active" : response.ryka_status === "inactive" ? "inactive" : "unknown";
  const text = (v: unknown) => typeof v === "string" && v ? v : null;
  return { status, lastLoginAt: text(response.last_login_at), activeAt: text(response.active_at) };
}

/** Sinais de uso da última sincronização: login registrado e movimentação recente. */
export function readClinicRykaUse(provision: { ryka_response?: unknown } | null | undefined) {
  const { lastLoginAt, activeAt } = readClinicRykaAccess(provision);
  return { lastLoginAt, activeAt };
}

export interface ClinicRevenue {
  revenue: number | null;
  rykaRevenue: number | null;
  manualRevenue: number | null;
  /** Vale o valor informado pela equipe (maior que o do Clínica Ryka, ou único). */
  adjusted: boolean;
}

const numeric = (value: unknown) => value === null || value === undefined || value === "" ? null : amount(Number(value));

/** O valor informado pela equipe permanece; o do Clínica Ryka só vale quando é maior que ele. */
export function resolveClinicRevenue(manual: unknown, ryka: unknown): ClinicRevenue {
  const manualRevenue = numeric(manual);
  const rykaRevenue = numeric(ryka);
  const adjusted = manualRevenue !== null && (rykaRevenue === null || manualRevenue > rykaRevenue);
  return { revenue: adjusted ? manualRevenue : rykaRevenue, rykaRevenue, manualRevenue, adjusted };
}

export interface ClinicGoalMonth extends ClinicRevenue {
  month: string;
  hasData: boolean;
  goal: number | null;
  units: ClinicGoalUnit[];
  manualGoal?: number | null;
  rykaGoal?: number | null;
}

/** A meta ajustada no ROY vale até a equipe voltar a usar a meta da integração. */
export function resolveClinicGoal(manual: unknown, ryka: unknown) {
  const manualGoal = numeric(manual);
  const rykaGoal = numeric(ryka);
  return { goal: manualGoal ?? rykaGoal, manualGoal, rykaGoal };
}

/** Os 12 meses de um ano para a ficha da cliente; meses sem envio nem valor informado ficam vazios, nunca zerados. */
export function buildClinicGoalYear(rows: { period_month: string; revenue_brl: number | null; raw_payload: unknown }[], year: number, manual: { month: string; revenue: unknown }[] = [], goals: { month: string; goal_amount: unknown }[] = []): ClinicGoalMonth[] {
  const byMonth = new Map(rows.map(row => [row.period_month.slice(0, 7), row]));
  const manualByMonth = new Map(manual.map(row => [String(row.month).slice(0, 7), row.revenue]));
  const goalsByMonth = new Map(goals.map(row => [row.month, row.goal_amount]));
  return Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    const row = byMonth.get(month);
    const revenue = resolveClinicRevenue(manualByMonth.get(month), row?.revenue_brl);
    const details = readClinicGoalDetails(row?.raw_payload);
    const goal = resolveClinicGoal(goalsByMonth.get(month), details.goal);
    return { month, hasData: !!row || revenue.revenue !== null || goal.goal !== null, ...revenue, ...details, ...goal };
  });
}

/** Resumo do ano da ficha: só entram meses com faturamento registrado; meta batida conta sobre os meses que têm meta. */
export function summarizeClinicGoalYear(months: ClinicGoalMonth[]) {
  const filled = months.filter(item => item.revenue !== null);
  const total = filled.reduce((sum, item) => sum + (item.revenue as number), 0);
  const withGoal = months.filter(item => clinicGoalProgress(item.revenue, item.goal).percent !== null);
  const best = filled.reduce<ClinicGoalMonth | null>((top, item) => !top || (item.revenue as number) > (top.revenue as number) ? item : top, null);
  return {
    months: filled.length,
    total,
    average: filled.length ? total / filled.length : null,
    withGoal: withGoal.length,
    reached: withGoal.filter(item => clinicGoalProgress(item.revenue, item.goal).reached).length,
    best: best && (best.revenue as number) > 0 ? { month: best.month, revenue: best.revenue as number } : null,
  };
}
