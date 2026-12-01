import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { clinicContactMarker, clinicGoalsChanged, readClinicGoalDetails } from "@/lib/cs/clinicGoalMetrics";

export function useCsClinicGoals(month: string, clientIds: string[]) {
  const { currentUser } = useCurrentUser();
  const accountId = currentUser?.account_id;
  const userId = currentUser?.id;
  // Leitura leve: só o horário do último dado recebido do Clínica Ryka no mês.
  const latest = useQuery({
    queryKey: ["cs-clinic-goals-latest", accountId, month],
    enabled: !!accountId && !!userId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_ryka_stats").select("updated_at").eq("account_id", accountId).eq("period_month", `${month}-01`).eq("source", "clinica_ryka").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data?.updated_at ?? null;
    },
  });
  const query = useQuery({
    queryKey: ["cs-clinic-goals", accountId, userId, month, [...clientIds].sort().join(",")],
    enabled: !!accountId && !!userId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      if (!accountId || !userId) throw new Error("Sessão indisponível");
      const visible = new Set(clientIds);
      const [stats, clients, contacts, conversations] = await Promise.all([
        fetchAllRows<{ client_id: string; revenue_brl: number; raw_payload: unknown; updated_at: string }>((from, to) => supabase.from("client_ryka_stats").select("client_id, revenue_brl, raw_payload, updated_at").eq("account_id", accountId).eq("period_month", `${month}-01`).eq("source", "clinica_ryka").order("id").range(from, to)),
        fetchAllRows<{ id: string; phone_e164: string }>((from, to) => supabase.from("clients").select("id, phone_e164").eq("account_id", accountId).order("id").range(from, to)),
        fetchAllRows<{ client_id: string; happened_at: string; summary: string; user_id: string | null }>((from, to) => supabase.from("client_checkins").select("client_id, happened_at, summary, user_id").eq("account_id", accountId).eq("source", "manual").like("summary", `%${clinicContactMarker(month)}%`).order("happened_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<{ id: string; client_id: string | null; phone_e164: string }>((from, to) => supabase.from("zapp_conversations").select("id, client_id, phone_e164").eq("account_id", accountId).eq("sector_id", "operacoes").eq("is_group", false).order("updated_at", { ascending: false }).order("id").range(from, to)),
      ]);
      for (const result of [stats, clients, contacts, conversations]) if (result.error) throw result.error;
      return {
        stats: new Map(stats.data.filter(r => visible.has(r.client_id)).map(r => [r.client_id, { revenue: r.revenue_brl, updatedAt: r.updated_at, ...readClinicGoalDetails(r.raw_payload) }])),
        phones: new Map(clients.data.filter(r => visible.has(r.id)).map(r => [r.id, r.phone_e164])),
        contacts: new Map(contacts.data.filter(r => visible.has(r.client_id)).reverse().map(r => [r.client_id, r])),
        conversations: new Map(conversations.data.filter(r => r.client_id && visible.has(r.client_id)).reverse().map(r => [r.client_id, r.id])),
      };
    },
  });
  const seen = useRef<{ month: string; at: string | null } | undefined>(undefined);
  const { refetch } = query;
  useEffect(() => {
    if (latest.data === undefined) return;
    const previous = seen.current?.month === month ? seen.current.at : undefined;
    seen.current = { month, at: latest.data };
    if (clinicGoalsChanged(previous, latest.data)) void refetch();
  }, [latest.data, month, refetch]);
  return query;
}
