/** A clínica movimentou o Clínica Ryka nos últimos 30 dias (agenda, consultas, leads ou pessoas ativas), mesmo sem novo login. */
export function hasRecentActivity(usage: Record<string, unknown> | null | undefined): boolean {
  if (!usage) return false;
  return ["leads_30d", "appointments_30d", "consultations_30d", "active_users_30d"].some((key) => Number(usage[key]) > 0);
}
