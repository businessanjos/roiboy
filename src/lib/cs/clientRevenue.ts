import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";

/** Lê um valor digitado em reais ("38.810,50"); vazio ou inválido vira null. */
export const parseCurrencyInput = (raw: string): number | null => {
  if (!raw) return null;
  const cleaned = raw.replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
};

/** Rótulo "nov/26" de um mês YYYY-MM, sem passar por UTC (que mostrava o mês anterior no Brasil). */
export const formatRevenueMonth = (month: string | null | undefined): string => {
  const match = /^(\d{4})-(\d{2})/.exec(month ?? "");
  if (!match) return "";
  return format(new Date(Number(match[1]), Number(match[2]) - 1, 1), "MMM/yy", { locale: ptBR });
};

/** Evolução (%) do faturamento atual sobre o inicial; sem um dos dois não há evolução. */
export const revenueGrowthPct = (initial: number | null | undefined, current: number | null | undefined): number | null => {
  if (!initial || initial <= 0 || current == null) return null;
  return ((current - initial) / initial) * 100;
};

/** O "faturamento atual" da cliente é sempre o do mês mais recente informado pela equipe. */
export function latestRevenueMonth(
  history: { month: string; revenue: number | string }[],
  current: { current_revenue: number | null; current_revenue_month: string | null } | null,
  editedMonth: string,
) {
  const months = new Map(history.filter(row => row.month).map(row => [String(row.month).slice(0, 7), Number(row.revenue)]));
  const legacy = current?.current_revenue_month;
  if (legacy && current.current_revenue != null && legacy !== editedMonth && !months.has(legacy)) months.set(legacy, current.current_revenue);
  const latest = [...months.keys()].sort().pop();
  return latest ? { month: latest, revenue: months.get(latest) as number } : null;
}

/** Único caminho de gravação do faturamento mensal informado pela equipe (ficha e Metas & faturamento). */
export async function saveClientMonthRevenue({ clientId, accountId, userId, month, value, notes }: { clientId: string; accountId: string; userId: string; month: string; value: number | null; notes?: string }) {
  if (value == null) {
    const { error } = await supabase.from("client_revenue_history").delete().eq("client_id", clientId).eq("month", month);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("client_revenue_history").upsert({ client_id: clientId, account_id: accountId, month, revenue: value, created_by: userId, ...(notes !== undefined ? { notes } : {}) } as any, { onConflict: "client_id,month" });
    if (error) throw error;
  }
  const [history, client] = await Promise.all([
    supabase.from("client_revenue_history").select("month, revenue").eq("client_id", clientId),
    supabase.from("clients").select("current_revenue, current_revenue_month").eq("id", clientId).maybeSingle(),
  ]);
  if (history.error) throw history.error;
  if (client.error) throw client.error;
  const latest = latestRevenueMonth(history.data ?? [], client.data as any, month);
  const { error } = await supabase.from("clients").update({ current_revenue: latest?.revenue ?? null, current_revenue_month: latest?.month ?? null } as any).eq("id", clientId);
  if (error) throw error;
}
