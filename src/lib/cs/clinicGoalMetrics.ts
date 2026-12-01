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