import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { CommissionMethod } from "../../supabase/functions/_shared/crCommission";

const db = supabase as any;

export type CommissionStatus = "arquivado" | "em_apuracao" | "aprovada" | "paga" | "conciliada";
export interface CommissionPeriodRow {
  id: string; recipient_key: string; recipient_name: string; is_external: boolean; month: string;
  active_clinics: number; rate_percent: number; base_cents: number; commission_cents: number; status: CommissionStatus;
  approved_at: string | null; paid_at: string | null; reconciled_at: string | null; note: string | null;
}
export interface CommissionEntryRow {
  id: string; charge_key: string; recipient_key: string; recipient_name: string; is_external: boolean; competence_month: string;
  paid_on: string | null; deal_id: string | null; clinic_name: string; contract_kind: string | null;
  payment_method: CommissionMethod; method_source: string; kind: "pagamento" | "pix_integral" | "estorno";
  base_cents: number; rate_percent: number; commission_cents: number;
}
export interface CommissionSellerRow { id: string; name: string; contact: string | null; is_active: boolean }
export interface CommissionAssignmentRow { deal_id: string; external_seller_id: string | null; payment_method: CommissionMethod | null; updated_at: string }
export interface CommissionAdjustmentRow {
  id: string; charge_key: string; original_base_cents: number; previous_base_cents: number; new_base_cents: number | null;
  reason: string; created_by_name: string; created_at: string;
}
export type CommissionAction = "approve" | "unapprove" | "pay" | "reconcile";

const num = (v: unknown) => Number(v) || 0;

/** Só a gestão aprova, paga, vincula recebedores e recalcula; o servidor confere de novo em cada ação. */
export function useCanManageCommissions() {
  const { currentUser } = useCurrentUser();
  return useQuery({
    queryKey: ["can-manage-pay-links", currentUser?.id],
    enabled: Boolean(currentUser),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return false;
      const { data } = await db.rpc("can_manage_spiff_payments", { _auth_user_id: auth.user.id });
      return data === true;
    },
  });
}

/**
 * Apuração das comissões de assinatura do CR. A gestão recalcula por trás sempre que chega uma leitura nova
 * do RykaPay; quem não é gestão só lê a própria comissão (a RLS decide).
 */
export function useCrCommissions(options: { enabled: boolean; canManage: boolean; portfolioAt?: string | null; portfolioPartial?: boolean }) {
  const { currentUser } = useCurrentUser();
  const qc = useQueryClient();
  const account = currentUser?.account_id;
  const key = ["cr-commissions", account, currentUser?.id];
  const enabled = Boolean(options.enabled && currentUser);

  const data = useQuery({
    queryKey: key,
    enabled,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const [periods, entries] = await Promise.all([
        db.from("cr_commission_periods").select("id,recipient_key,recipient_name,is_external,month,active_clinics,rate_percent,base_cents,commission_cents,status,approved_at,paid_at,reconciled_at,note").order("month", { ascending: false }).limit(5000),
        db.from("cr_commission_entries").select("id,charge_key,recipient_key,recipient_name,is_external,competence_month,paid_on,deal_id,clinic_name,contract_kind,payment_method,method_source,kind,base_cents,rate_percent,commission_cents").order("paid_on", { ascending: false }).limit(10000),
      ]);
      if (periods.error || entries.error) throw new Error("Não foi possível carregar as comissões.");
      return {
        periods: (periods.data as any[]).map(p => ({ ...p, rate_percent: num(p.rate_percent), base_cents: num(p.base_cents), commission_cents: num(p.commission_cents) })) as CommissionPeriodRow[],
        entries: (entries.data as any[]).map(e => ({ ...e, rate_percent: num(e.rate_percent), base_cents: num(e.base_cents), commission_cents: num(e.commission_cents) })) as CommissionEntryRow[],
      };
    },
  });

  const setup = useQuery({
    queryKey: ["cr-commission-setup", account],
    enabled: enabled && options.canManage,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const [sellers, links, adjustments] = await Promise.all([
        db.from("cr_commission_sellers").select("id,name,contact,is_active").order("name").limit(1000),
        db.from("cr_commission_assignments").select("deal_id,external_seller_id,payment_method,updated_at").limit(5000),
        db.from("cr_commission_entry_adjustments").select("id,charge_key,original_base_cents,previous_base_cents,new_base_cents,reason,created_by_name,created_at").order("created_at", { ascending: false }).limit(5000),
      ]);
      if (sellers.error || links.error || adjustments.error) throw new Error("Não foi possível carregar os recebedores.");
      return {
        sellers: sellers.data as CommissionSellerRow[], assignments: links.data as CommissionAssignmentRow[],
        adjustments: (adjustments.data as any[]).map(a => ({
          ...a, original_base_cents: num(a.original_base_cents), previous_base_cents: num(a.previous_base_cents),
          new_base_cents: a.new_base_cents === null ? null : num(a.new_base_cents),
        })) as CommissionAdjustmentRow[],
      };
    },
  });

  const refresh = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: ["cr-commission-setup", account] })]);
  };
  const sync = useMutation({
    mutationFn: async () => {
      const { data: result, error } = await supabase.functions.invoke("cr-commission-sync", { body: {} });
      if (error) throw new Error("Não foi possível atualizar a apuração.");
      return result as { ok?: boolean; skipped?: string };
    },
    onSettled: () => refresh(),
  });

  // Recalcula uma vez para cada leitura nova e completa do RykaPay.
  const lastSynced = useRef<string | null>(null);
  const checking = useRef(false);
  useEffect(() => {
    // Durante a conferência pedida no botão Apurar, o recálculo é feito por ela, uma vez só.
    if (checking.current) return;
    if (!enabled || !options.canManage || !options.portfolioAt || options.portfolioPartial) return;
    if (lastSynced.current === options.portfolioAt) return;
    lastSynced.current = options.portfolioAt;
    sync.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, options.canManage, options.portfolioAt, options.portfolioPartial]);

  /**
   * Botão Apurar: consulta o RykaPay agora e recalcula com essa leitura.
   * Leitura incompleta não recalcula nada (`partial`), para nunca tratar parcela não lida como não paga.
   */
  const check = useMutation({
    mutationFn: async (read: () => Promise<{ data?: { generatedAt: string; partial: boolean }; isError: boolean; error: unknown }>) => {
      checking.current = true;
      try {
        const fresh = await read();
        if (fresh.isError || !fresh.data) throw new Error(fresh.error instanceof Error ? fresh.error.message : "Não foi possível consultar o RykaPay. Tente novamente.");
        if (fresh.data.partial) return { partial: true };
        lastSynced.current = fresh.data.generatedAt;
        const result = await sync.mutateAsync();
        return { partial: result?.skipped === "partial" };
      } finally {
        checking.current = false;
      }
    },
  });

  const setStatus = useMutation({
    mutationFn: async (input: { periodId: string; action: CommissionAction; note?: string }) => {
      const { error } = await db.rpc("cr_commission_set_status", { _period_id: input.periodId, _action: input.action, _note: input.note ?? null });
      if (error) throw new Error(error.message || "Não foi possível mudar a situação.");
    },
    onSettled: () => refresh(),
  });

  const saveSeller = useMutation({
    mutationFn: async (input: { id?: string; name: string; contact?: string | null; is_active?: boolean }) => {
      const row = { name: input.name.trim(), contact: input.contact?.trim() || null, ...(input.is_active === undefined ? {} : { is_active: input.is_active }) };
      const res = input.id
        ? await db.from("cr_commission_sellers").update(row).eq("id", input.id)
        : await db.from("cr_commission_sellers").insert({ ...row, account_id: account });
      if (res.error) throw new Error(res.error.code === "23505" ? "Já existe um recebedor com esse nome." : "Não foi possível salvar o recebedor.");
    },
    onSettled: () => refresh(),
  });

  /** Vincula (ou desvincula, com `sellerId: null`) várias clínicas a um recebedor externo e recalcula. */
  const assign = useMutation({
    mutationFn: async (input: { dealIds: string[]; sellerId: string | null }) => {
      const rows = input.dealIds.map(deal_id => ({ account_id: account, deal_id, external_seller_id: input.sellerId }));
      const { error } = await db.from("cr_commission_assignments").upsert(rows, { onConflict: "account_id,deal_id" });
      if (error) throw new Error("Não foi possível vincular as vendas.");
      await sync.mutateAsync().catch(() => undefined);
    },
    onSettled: () => refresh(),
  });

  /** Correção da forma de pagamento de uma clínica pela gestão (`null` volta ao que o RykaPay/negócio informam). */
  const setMethod = useMutation({
    mutationFn: async (input: { dealId: string; method: CommissionMethod | null }) => {
      const { error } = await db.from("cr_commission_assignments").upsert(
        { account_id: account, deal_id: input.dealId, payment_method: input.method }, { onConflict: "account_id,deal_id" });
      if (error) throw new Error("Não foi possível corrigir a forma de pagamento.");
      await sync.mutateAsync().catch(() => undefined);
    },
    onSettled: () => refresh(),
  });

  /** Só administrador corrige o valor de um lançamento; o servidor confere de novo e grava o histórico. */
  const canAdjust = useQuery({
    queryKey: ["cr-commission-can-adjust", currentUser?.id],
    enabled: enabled && options.canManage,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => { const { data: ok } = await db.rpc("cr_commission_can_adjust"); return ok === true; },
  });
  /** Corrige a base de um lançamento em mês aberto (`baseCents: null` volta ao valor do RykaPay), sempre com motivo. */
  const adjustBase = useMutation({
    mutationFn: async (input: { entryId: string; baseCents: number | null; reason: string }) => {
      const { error } = await db.rpc("cr_commission_adjust_entry", { _entry_id: input.entryId, _base_cents: input.baseCents, _reason: input.reason });
      if (error) throw new Error(error.message || "Não foi possível corrigir o valor.");
    },
    onSettled: () => refresh(),
  });

  return {
    adjustments: setup.data?.adjustments ?? [], canAdjust: canAdjust.data === true, adjustBase,
    periods: data.data?.periods ?? [], entries: data.data?.entries ?? [],
    sellers: setup.data?.sellers ?? [], assignments: setup.data?.assignments ?? [],
    isLoading: enabled && data.isLoading, isError: data.isError, isSyncing: sync.isPending,
    check, setStatus, saveSeller, assign, setMethod,
  };
}
