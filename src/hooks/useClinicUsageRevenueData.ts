import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import type { UsageTrendRow } from "@/lib/dashboard/clinicUsageRevenue";

/** Leituras (somente leitura, sob as permissões de quem está logado) do quadro de uso × faturamento do Dashboard. */
export function useClinicUsageRevenueData(accountId?: string) {
  return useQuery({
    queryKey: ["dashboard-clinic-usage-revenue", accountId],
    enabled: !!accountId,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 15,
    queryFn: async () => {
      // Consultas longas estouram a inferência de tipos gerados; os formatos estão declarados em cada leitura.
      const db = supabase as any;
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
      const [manual, ryka, overrides, clients, daily] = await Promise.all([
        fetchAllRows<{ client_id: string; month: string; revenue: number }>((from, to) => db.from("client_revenue_history").select("client_id, month, revenue").eq("account_id", accountId!).order("month").order("id").range(from, to)),
        fetchAllRows<{ client_id: string; period_month: string; revenue_brl: number; version: unknown; goal: unknown }>((from, to) => db.from("client_ryka_stats").select("client_id, period_month, revenue_brl, version:raw_payload->version, goal:raw_payload->goal_brl").eq("account_id", accountId!).order("period_month").order("id").range(from, to)),
        fetchAllRows<{ client_id: string; month: string; goal_amount: number }>((from, to) => db.from("client_monthly_goal_overrides").select("client_id, month, goal_amount").eq("account_id", accountId!).order("month").order("client_id").range(from, to)),
        fetchAllRows<{ id: string; initial_revenue: number | null }>((from, to) => db.from("clients").select("id, initial_revenue").eq("account_id", accountId!).order("id").range(from, to)),
        fetchAllRows<UsageTrendRow>((from, to) => db.from("client_ryka_usage_daily").select("client_id, snapshot_date, last_login_at, leads_30d, appointments_30d, consultations_30d, active_users_30d").eq("account_id", accountId!).gte("snapshot_date", since).order("snapshot_date").order("id").range(from, to)),
      ]);
      for (const result of [manual, ryka, overrides, clients, daily]) if (result.error) throw result.error;
      return {
        manual: manual.data,
        // Só entregas no formato atual trazem a meta do mês.
        ryka: ryka.data.map(row => ({ client_id: row.client_id, period_month: row.period_month, revenue_brl: row.revenue_brl, goal: row.version === 1 ? row.goal : null })),
        goalOverrides: overrides.data,
        initialById: new Map(clients.data.map(row => [row.id, row.initial_revenue === null ? null : Number(row.initial_revenue)])),
        daily: daily.data,
      };
    },
  });
}
