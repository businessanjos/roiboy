import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { clinicContactMarker, clinicGoalsChanged, readClinicContactMonth, readClinicGoalDetails, readClinicRykaAccess, resolveClinicRevenue, resolveClinicGoal } from "@/lib/cs/clinicGoalMetrics";
import type { ClinicUsageInfo } from "@/lib/ryka/clinicUsage";
import { saveClientMonthRevenue } from "@/lib/cs/clientRevenue";
import { filterVisiblePeople } from "@/lib/peopleVisibility";
import { isCsTeamRoleName } from "@/lib/cs/csTeam";
import { showInCsConsultantFilter } from "@/lib/csInProgress";

export interface ClinicGoalCheck {
  id: string;
  clientId: string;
  month: string;
  at: string;
  userId: string | null;
  userName: string;
  viaRoyZapp: boolean;
}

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
      const [ryka, manual, goals] = await Promise.all([
        supabase.from("client_ryka_stats").select("updated_at").eq("account_id", accountId).eq("period_month", `${month}-01`).eq("source", "clinica_ryka").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("client_revenue_history").select("updated_at").eq("account_id", accountId).eq("month", month).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("client_monthly_goal_overrides").select("updated_at").eq("account_id", accountId).eq("month", month).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (ryka.error) throw ryka.error;
      if (manual.error) throw manual.error;
      if (goals.error) throw goals.error;
      const stamps = [ryka.data?.updated_at, manual.data?.updated_at, goals.data?.updated_at];
      return stamps.some(Boolean) ? stamps.map(v => v ?? "").join("|") : null;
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
      const [stats, manual, clients, conversations, goals, provisions] = await Promise.all([
        fetchAllRows<{ client_id: string; revenue_brl: number; raw_payload: unknown; updated_at: string }>((from, to) => supabase.from("client_ryka_stats").select("client_id, revenue_brl, raw_payload, updated_at").eq("account_id", accountId).eq("period_month", `${month}-01`).eq("source", "clinica_ryka").order("id").range(from, to)),
        fetchAllRows<{ client_id: string; revenue: number }>((from, to) => supabase.from("client_revenue_history").select("client_id, revenue").eq("account_id", accountId).eq("month", month).order("id").range(from, to)),
        fetchAllRows<{ id: string; phone_e164: string; logo_url: string | null }>((from, to) => supabase.from("clients").select("id, phone_e164, logo_url").eq("account_id", accountId).order("id").range(from, to)),
        fetchAllRows<{ id: string; client_id: string | null; phone_e164: string }>((from, to) => supabase.from("zapp_conversations").select("id, client_id, phone_e164").eq("account_id", accountId).eq("sector_id", "operacoes").eq("is_group", false).order("updated_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<{ client_id: string; goal_amount: number }>((from, to) => supabase.from("client_monthly_goal_overrides").select("client_id, goal_amount").eq("account_id", accountId).eq("month", month).order("client_id").range(from, to)),
        fetchAllRows<{ client_id: string; status: string; ryka_response: unknown }>((from, to) => supabase.from("client_ryka_provisions").select("client_id, status, ryka_response").eq("account_id", accountId).order("created_at", { ascending: false }).order("id").range(from, to)),
      ]);
      for (const result of [stats, manual, clients, conversations, goals, provisions]) if (result.error) throw result.error;
      // Uso do Clínica Ryka: último acesso da clínica, pela liberação mais recente de cada cliente.
      const usage = new Map<string, ClinicUsageInfo>();
      for (const row of provisions.data) if (visible.has(row.client_id) && !usage.has(row.client_id)) usage.set(row.client_id, { hasAccess: row.status === "success" || row.status === "active", lastLoginAt: readClinicRykaAccess(row).lastLoginAt });
      // Faturamento: o valor informado pela equipe permanece; o do Clínica Ryka só vale quando é maior.
      const rykaByClient = new Map(stats.data.map(r => [r.client_id, r]));
      const manualByClient = new Map(manual.data.map(r => [r.client_id, r.revenue]));
      const goalByClient = new Map(goals.data.map(r => [r.client_id, r.goal_amount]));
      return {
        stats: new Map([...new Set([...rykaByClient.keys(), ...manualByClient.keys(), ...goalByClient.keys()])].filter(id => visible.has(id)).map(id => {
          const ryka = rykaByClient.get(id);
          const details = readClinicGoalDetails(ryka?.raw_payload);
          return [id, { ...resolveClinicRevenue(manualByClient.get(id), ryka?.revenue_brl), updatedAt: ryka?.updated_at ?? null, ...details, ...resolveClinicGoal(goalByClient.get(id), details.goal) }] as const;
        })),
        usage,
        phones: new Map(clients.data.filter(r => visible.has(r.id)).map(r => [r.id, r.phone_e164])),
        photos: new Map(clients.data.filter(r => visible.has(r.id) && r.logo_url).map(r => [r.id, r.logo_url as string])),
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

const checksKey = (accountId?: string) => ["cs-clinic-goal-checks", accountId];

/** Todos os checks de meta da conta (qualquer competência), do mais recente ao mais antigo. */
export function useCsClinicGoalChecks() {
  const { currentUser } = useCurrentUser();
  const accountId = currentUser?.account_id;
  return useQuery({
    queryKey: checksKey(accountId),
    enabled: !!accountId,
    staleTime: 60_000,
    queryFn: async (): Promise<ClinicGoalCheck[]> => {
      const [checks, users] = await Promise.all([
        fetchAllRows<{ id: string; client_id: string; happened_at: string; summary: string; user_id: string | null; channel: string | null }>((from, to) => supabase.from("client_checkins").select("id, client_id, happened_at, summary, user_id, channel").eq("account_id", accountId).eq("source", "manual").like("summary", "%[meta-clinica:%").order("happened_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<{ id: string; name: string | null }>((from, to) => supabase.from("users").select("id, name").eq("account_id", accountId).order("id").range(from, to)),
      ]);
      if (checks.error) throw checks.error;
      if (users.error) throw users.error;
      const names = new Map(filterVisiblePeople(users.data).map(u => [u.id, u.name ?? ""]));
      return checks.data.flatMap(row => {
        const month = readClinicContactMonth(row.summary);
        return month ? [{ id: row.id, clientId: row.client_id, month, at: row.happened_at, userId: row.user_id, userName: (row.user_id && names.get(row.user_id)) || "Equipe", viaRoyZapp: row.channel === "whatsapp" }] : [];
      });
    },
  });
}

/** Check direto na lista (sem abrir o RoyZapp) e o desfazer do próprio check. */
export function useCsClinicGoalCheckActions() {
  const { currentUser } = useCurrentUser();
  const qc = useQueryClient();
  const accountId = currentUser?.account_id;
  const refreshOthers = (clientId: string) => {
    qc.invalidateQueries({ queryKey: ["client-checkins", clientId] });
    qc.invalidateQueries({ queryKey: ["checkpoints-panel"] });
  };
  const add = useMutation({
    mutationFn: async ({ clientId, month }: { clientId: string; month: string }): Promise<ClinicGoalCheck> => {
      if (!accountId || !currentUser?.id) throw new Error("Sessão indisponível");
      const at = new Date().toISOString();
      const { data, error } = await supabase.from("client_checkins").insert({ account_id: accountId, client_id: clientId, user_id: currentUser.id, happened_at: at, initiated_by: "consultor", channel: "outro", kind: "contato", source: "manual", summary: `Acompanhamento de meta e faturamento da clínica — ${month}. ${clinicContactMarker(month)}` }).select("id").single();
      if (error) throw error;
      return { id: data.id, clientId, month, at, userId: currentUser.id, userName: currentUser.name ?? "Você", viaRoyZapp: false };
    },
    onSuccess: check => {
      qc.setQueryData<ClinicGoalCheck[]>(checksKey(accountId), old => [check, ...(old ?? [])]);
      refreshOthers(check.clientId);
    },
  });
  const undo = useMutation({
    mutationFn: async (check: ClinicGoalCheck) => {
      if (!accountId) throw new Error("Sessão indisponível");
      const { error } = await supabase.from("client_checkins").delete().eq("id", check.id).eq("account_id", accountId).select("id").single();
      if (error) throw error;
      return check;
    },
    onSuccess: check => {
      qc.setQueryData<ClinicGoalCheck[]>(checksKey(accountId), old => (old ?? []).filter(c => c.id !== check.id));
      refreshOthers(check.clientId);
    },
  });
  return { add, undo, refresh: () => qc.invalidateQueries({ queryKey: checksKey(accountId) }) };
}

export interface CsGoalNotificationSettings {
  notify_reached_consultant: boolean;
  notify_reached_managers: boolean;
  notify_near_consultant: boolean;
  notify_near_managers: boolean;
  near_percent: number;
  manager_user_ids: string[];
}

export const CS_GOAL_NOTIFICATION_DEFAULTS: CsGoalNotificationSettings = {
  notify_reached_consultant: true,
  notify_reached_managers: true,
  notify_near_consultant: true,
  notify_near_managers: true,
  near_percent: 10,
  manager_user_ids: [],
};

export function useCsGoalNotificationSettings(enabled = true) {
  const { currentUser } = useCurrentUser();
  const qc = useQueryClient();
  const accountId = currentUser?.account_id;
  const key = ["cs-goal-notification-settings", accountId];
  const settings = useQuery({
    queryKey: key,
    enabled: enabled && !!accountId,
    queryFn: async (): Promise<CsGoalNotificationSettings> => {
      const { data, error } = await supabase.from("cs_goal_notification_settings").select("notify_reached_consultant, notify_reached_managers, notify_near_consultant, notify_near_managers, near_percent, manager_user_ids").eq("account_id", accountId).maybeSingle();
      if (error) throw error;
      return data ?? CS_GOAL_NOTIFICATION_DEFAULTS;
    },
  });
  const people = useQuery({
    queryKey: ["cs-goal-notification-people-cs", accountId],
    enabled: enabled && !!accountId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("id, name, email, is_active, team_role:team_roles(name), user_team_roles(team_roles(name))").eq("account_id", accountId).order("name");
      if (error) throw error;
      // Só o time de CS/CX pode ser escolhido como gestor dos avisos de meta.
      return (filterVisiblePeople(data) as any[]).filter(u => u.is_active !== false && u.name).map(u => ({
        id: u.id as string,
        name: u.name as string,
        isCs: showInCsConsultantFilter(u.name) && [u.team_role?.name, ...(u.user_team_roles ?? []).map((r: any) => r.team_roles?.name)].some(isCsTeamRoleName),
      }));
    },
  });
  const save = useMutation({
    mutationFn: async (value: CsGoalNotificationSettings) => {
      if (!accountId || !currentUser?.id) throw new Error("Sessão indisponível");
      const { error } = await supabase.from("cs_goal_notification_settings").upsert({ account_id: accountId, ...value, updated_by: currentUser.id, updated_at: new Date().toISOString() }, { onConflict: "account_id" });
      if (error) throw error;
      return value;
    },
    onSuccess: value => qc.setQueryData(key, value),
  });
  return { settings, people, save };
}

/** Histórico de faturamento e meta de uma cliente (todos os meses enviados pelo Clínica Ryka) e a situação dela lá. */
export function useClientClinicGoalHistory(clientId: string | undefined) {
  return useQuery({
    queryKey: ["client-clinic-goal-history", clientId],
    enabled: !!clientId,
    staleTime: 60_000,
    queryFn: async () => {
      const [stats, manual, provision, goals] = await Promise.all([
        supabase.from("client_ryka_stats").select("period_month, revenue_brl, raw_payload, updated_at").eq("client_id", clientId).eq("source", "clinica_ryka").order("period_month"),
        supabase.from("client_revenue_history").select("month, revenue").eq("client_id", clientId).order("month"),
        supabase.from("client_ryka_provisions").select("status, ryka_response").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("client_monthly_goal_overrides").select("month, goal_amount").eq("client_id", clientId).order("month"),
      ]);
      if (stats.error) throw stats.error;
      if (manual.error) throw manual.error;
      if (provision.error) throw provision.error;
      if (goals.error) throw goals.error;
      return { rows: stats.data ?? [], manual: manual.data ?? [], goals: goals.data ?? [], access: readClinicRykaAccess(provision.data), hasAccess: provision.data?.status === "success" || provision.data?.status === "active" };
    },
  });
}

/** Tudo que mostra o faturamento da cliente (ficha, linha do tempo e Metas & faturamento) recarrega junto. */
export function refreshClientRevenueViews(qc: ReturnType<typeof useQueryClient>, clientId: string) {
  qc.invalidateQueries({ queryKey: ["client-clinic-goal-history", clientId] });
  qc.invalidateQueries({ queryKey: ["client-revenue-changes", clientId] });
  qc.invalidateQueries({ queryKey: ["cs-clinic-goals"] });
}

/** Informa, corrige ou remove (value null) o faturamento de um mês da cliente. */
export function useSaveClientMonthRevenue() {
  const { currentUser } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clientId, month, value }: { clientId: string; month: string; value: number | null }) => {
      if (!currentUser?.account_id || !currentUser.id) throw new Error("Sessão indisponível");
      await saveClientMonthRevenue({ clientId, accountId: currentUser.account_id, userId: currentUser.id, month, value });
      return clientId;
    },
    onSuccess: clientId => refreshClientRevenueViews(qc, clientId),
  });
}

/** A meta consolidada ajustada no ROY nunca sobrescreve os envios da integração. */
export function useSaveClientMonthGoal() {
  const { currentUser } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clientId, month, value }: { clientId: string; month: string; value: number | null }) => {
      if (!currentUser?.account_id || !currentUser.auth_user_id) throw new Error("Sessão indisponível");
      if (value !== null && (!Number.isFinite(value) || value <= 0)) throw new Error("Meta inválida");
      const result = value === null
        ? await supabase.from("client_monthly_goal_overrides").delete().eq("client_id", clientId).eq("account_id", currentUser.account_id).eq("month", month).select("client_id").single()
        : await supabase.from("client_monthly_goal_overrides").upsert({ client_id: clientId, account_id: currentUser.account_id, month, goal_amount: value, updated_by: currentUser.auth_user_id, updated_at: new Date().toISOString() }, { onConflict: "client_id,month" }).select("client_id").single();
      if (result.error) throw result.error;
      return clientId;
    },
    onSuccess: clientId => refreshClientRevenueViews(qc, clientId),
  });
}

/** Alterações de faturamento da cliente para a linha do tempo: quem mudou, quando e de quanto para quanto. */
export function useClientRevenueChanges(clientId: string | undefined) {
  return useQuery({
    queryKey: ["client-revenue-changes", clientId],
    enabled: !!clientId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_revenue_changes").select("id, month, old_revenue, new_revenue, created_at, users(name, avatar_url)").eq("client_id", clientId).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });
}
