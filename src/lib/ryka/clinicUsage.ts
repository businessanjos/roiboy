/** Classificação de uso das clínicas na Ryka (somente leitura, para o painel). */
export type UsageBucket = "ativa_7d" | "ativa_30d" | "parada_30d" | "nunca" | "sem_acesso";

export interface UsageInput {
  hasAccess: boolean;
  lastLoginAt: string | null;
  activeUsers30d?: number | null;
  leads30d?: number | null;
  appointments30d?: number | null;
  consultations30d?: number | null;
  hasActionPlan?: boolean | null;
  usersTotal?: number | null;
  modulesCount?: number | null;
}

const DAY = 86_400_000;

export function daysSince(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null;
}

/** Movimentação nos últimos 30 dias (agenda, consultas, leads ou pessoas ativas), mesmo sem novo login registrado. */
export function hasRecentClinicActivity(u: { leads30d?: number | null; appointments30d?: number | null; consultations30d?: number | null; activeUsers30d?: number | null }) {
  return [u.leads30d, u.appointments30d, u.consultations30d, u.activeUsers30d].some(v => Number(v) > 0);
}

export function usageBucket(u: UsageInput, now = Date.now()): UsageBucket {
  if (!u.hasAccess) return "sem_acesso";
  const d = daysSince(u.lastLoginAt, now);
  // Sessão que nunca expira não gera novo login: agenda ou leads recentes contam como uso.
  if ((d == null || d > 30) && hasRecentClinicActivity(u)) return "ativa_30d";
  if (d == null) return "nunca";
  if (d <= 7) return "ativa_7d";
  if (d <= 30) return "ativa_30d";
  return "parada_30d";
}

/** Pilares do índice de intensidade (0-100). */
export interface ScoreBreakdown { recencia: number; tracao: number; equipe: number; modulos: number; plano: number; total: number }
export const SCORE_MAX = { recencia: 30, tracao: 25, equipe: 20, modulos: 15, plano: 10 } as const;

/** Índice 0-100: recência (30) + tração leads/agenda (25) + adoção da equipe (20) + módulos (15) + plano de ação (10). */
export function usageScoreBreakdown(u: UsageInput, now = Date.now()): ScoreBreakdown {
  const zero = { recencia: 0, tracao: 0, equipe: 0, modulos: 0, plano: 0, total: 0 };
  if (!u.hasAccess) return zero;
  const d = daysSince(u.lastLoginAt, now);
  const recencia = d == null ? 0 : d <= 1 ? 30 : d <= 7 ? 24 : d <= 15 ? 15 : d <= 30 ? 8 : 0;
  const cap = (v: number | null | undefined, max: number, pts: number) => Math.min(pts, (Math.max(0, v ?? 0) / max) * pts);
  const tracao = cap(u.leads30d, 50, 15) + cap((u.appointments30d ?? 0) + (u.consultations30d ?? 0), 40, 10);
  const act = u.activeUsers30d ?? 0;
  const equipe = u.usersTotal && u.usersTotal > 0
    ? cap(act, 5, 10) + Math.min(10, (act / u.usersTotal) * 10)
    : cap(act, 5, 20);
  const modulos = cap(u.modulesCount, 4, 15);
  const plano = u.hasActionPlan ? 10 : 0;
  const total = Math.round(recencia + tracao + equipe + modulos + plano);
  return { recencia, tracao: Math.round(tracao), equipe: Math.round(equipe), modulos: Math.round(modulos), plano, total };
}

export function usageScore(u: UsageInput, now = Date.now()): number {
  return usageScoreBreakdown(u, now).total;
}

export type EngagementLevel = "power" | "engajada" | "moderada" | "baixa";
export function engagementLevel(score: number): EngagementLevel {
  return score >= 75 ? "power" : score >= 50 ? "engajada" : score >= 25 ? "moderada" : "baixa";
}
export const LEVEL_LABEL: Record<EngagementLevel, string> = { power: "Uso intenso", engajada: "Engajada", moderada: "Moderada", baixa: "Baixo uso" };

export const BUCKET_LABEL: Record<UsageBucket, string> = {
  ativa_7d: "Usou nos últimos 7 dias",
  ativa_30d: "Usou entre 8 e 30 dias",
  parada_30d: "Parada há mais de 30 dias",
  nunca: "Liberada, nunca entrou",
  sem_acesso: "Acesso não liberado",
};

/** Uso do Clínica Ryka pelo último acesso de qualquer pessoa da clínica ou pela movimentação recente. */
export type ClinicUsageLevel = "em_uso" | "atencao" | "parada" | "sem_uso" | "sem_acesso";
/** `activeAt`: dia da última leitura em que a clínica tinha agenda ou leads movimentados nos 30 dias anteriores. */
export interface ClinicUsageInfo { hasAccess: boolean; lastLoginAt: string | null; activeAt?: string | null }

/** Último sinal de uso: o mais recente entre o login registrado e a movimentação lida do Clínica Ryka. */
export function lastUseAt(u: Pick<ClinicUsageInfo, "lastLoginAt" | "activeAt"> | null | undefined): string | null {
  const valid = [u?.lastLoginAt, u?.activeAt].filter((v): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)));
  return valid.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}

/** Em uso só pela movimentação: o login registrado está parado (15+ dias ou nunca), mas agenda ou leads seguem ativos. */
export function inUseByActivity(u: Pick<ClinicUsageInfo, "lastLoginAt" | "activeAt"> | null | undefined, now = Date.now()) {
  const active = daysSince(u?.activeAt ?? null, now);
  const login = daysSince(u?.lastLoginAt ?? null, now);
  return active != null && active <= 30 && (login == null || login >= 15);
}

/** Conta o último sinal de uso (login ou movimentação). Até 14 dias: em uso; de 15 a 30: atenção; mais de 30: parada (ativa sem uso); nunca entrou: sem uso. */
export function clinicUsageLevel(u: ClinicUsageInfo | null | undefined, now = Date.now()): ClinicUsageLevel {
  if (!u?.hasAccess) return "sem_acesso";
  const d = daysSince(lastUseAt(u), now);
  if (d == null) return "sem_uso";
  return d > 30 ? "parada" : d >= 15 ? "atencao" : "em_uso";
}

/** Usa de fato: acessou nos últimos 30 dias. Só quem não usa pode ter a meta definida pela equipe no ROY. */
export function usesClinicRyka(u: ClinicUsageInfo | null | undefined, now = Date.now()) {
  const level = clinicUsageLevel(u, now);
  return level === "em_uso" || level === "atencao";
}

export type ClinicUsageFilter = "using" | "week" | "month" | "never" | "all";
export const CLINIC_USAGE_FILTERS: { value: ClinicUsageFilter; label: string }[] = [
  { value: "using", label: "Em uso" },
  { value: "week", label: "Mais de 1 semana sem acessar" },
  { value: "month", label: "Mais de 1 mês sem acessar" },
  { value: "never", label: "Sem uso" },
  { value: "all", label: "Todas" },
];

/** "Mais de 1 semana" inclui quem está há mais de 1 mês; "Sem uso" é quem nunca acessou. */
export function matchesClinicUsageFilter(u: ClinicUsageInfo | null | undefined, filter: ClinicUsageFilter, now = Date.now()) {
  if (filter === "all") return true;
  const d = u?.hasAccess ? daysSince(lastUseAt(u), now) : null;
  if (filter === "never") return d == null;
  if (d == null) return false;
  return filter === "using" ? d <= 30 : filter === "week" ? d > 7 : d > 30;
}

/** Último acesso exato, no horário de Brasília. */
export function formatLastAccess(iso: string | null | undefined) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return null;
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return parts.replace(", ", " às ");
}
