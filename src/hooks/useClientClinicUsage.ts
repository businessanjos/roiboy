import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readClinicRykaAccess } from "@/lib/cs/clinicGoalMetrics";
import type { ClinicUsageInfo } from "@/lib/ryka/clinicUsage";

/** Uso do Clínica Ryka de cada cliente da conta, pela liberação mais recente (mesma leitura de Metas & faturamento). */
export function useClientClinicUsage() {
  const { currentUser } = useCurrentUser();
  const accountId = currentUser?.account_id;
  const query = useQuery({
    queryKey: ["client-clinic-usage", accountId],
    enabled: !!accountId,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 15,
    queryFn: async () => {
      const { data, error } = await fetchAllRows<{ client_id: string; status: string; ryka_response: unknown }>((from, to) =>
        supabase.from("client_ryka_provisions").select("client_id, status, ryka_response").eq("account_id", accountId!).order("created_at", { ascending: false }).order("id").range(from, to),
      );
      if (error) throw error;
      return data;
    },
  });
  const usageById = useMemo(() => {
    const map = new Map<string, ClinicUsageInfo>();
    for (const row of query.data ?? []) {
      if (!map.has(row.client_id)) map.set(row.client_id, { hasAccess: row.status === "success" || row.status === "active", lastLoginAt: readClinicRykaAccess(row).lastLoginAt });
    }
    return map;
  }, [query.data]);
  return { usageById, isLoading: query.isLoading };
}
