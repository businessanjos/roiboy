import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { toast } from "sonner";
import { fetchAllRows } from "@/lib/fetchAllRows";
import type { RulerContactExtra } from "@/lib/zappRulerFilters";

/** Lê e-mails/telefones guardados como lista de textos ou de objetos. */
function flattenContactList(value: unknown, keys: string[]): string[] {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string") out.push(item);
    else if (item && typeof item === "object") {
      for (const k of keys) {
        const v = (item as Record<string, unknown>)[k];
        if (typeof v === "string" && v) out.push(v);
      }
    }
  }
  return out;
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export interface RulerTemplateStep {
  id?: string;
  offset_days: number;
  title: string;
  message: string;
  sort_order: number;
  /** Toque apenas de atividade (tarefa interna), sem envio de mensagem. */
  is_task?: boolean;
}


export interface RulerTemplate {
  id: string;
  account_id: string;
  sector_id: string | null;
  name: string;
  description: string | null;
  is_active: boolean;
  default_auto_send: boolean;
  send_window_start: number;
  send_window_end: number;
  stop_on_reply: boolean;
  steps: RulerTemplateStep[];
}

export interface RulerTouch {
  id: string;
  enrollment_id: string;
  offset_days: number;
  sort_order: number;
  title: string;
  message: string;
  scheduled_at: string;
  auto_send: boolean;
  is_task?: boolean;

  status: string;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
}

export interface RulerEnrollment {
  id: string;
  account_id: string;
  sector_id: string | null;
  template_id: string | null;
  template_name: string | null;
  conversation_id: string | null;
  lead_id?: string | null;
  client_id?: string | null;
  contact_name: string | null;
  contact_phone: string;
  assigned_to: string | null;
  start_date: string;
  due_time: string;
  auto_send: boolean;
  send_window_start: number;
  send_window_end: number;
  stop_on_reply: boolean;
  status: string;
  cancel_reason: string | null;
  created_at: string;
  touches: RulerTouch[];
}

/** Presets prontos, no mesmo espírito da régua da Clínica Ryka. */
export const RULER_PRESETS: Array<{ id: string; label: string; steps: RulerTemplateStep[] }> = [
  {
    id: "curta",
    label: "Curta — 3 toques (D+1, D+3, D+7)",
    steps: [
      { offset_days: 1, title: "Toque 1 — Retomar contato", message: "Oi {primeiro_nome}! Passando para retomar nossa conversa. Ficou alguma dúvida que eu possa esclarecer?", sort_order: 0 },
      { offset_days: 3, title: "Toque 2 — Trazer valor", message: "Oi {primeiro_nome}! Separei um material que pode te ajudar a decidir. Posso te enviar?", sort_order: 1 },
      { offset_days: 7, title: "Toque 3 — Chamada de decisão", message: "Oi {primeiro_nome}! Vamos definir o próximo passo? Consigo te encaixar ainda esta semana.", sort_order: 2 },
    ],
  },
  {
    id: "padrao",
    label: "Padrão — 5 toques (D+1, D+3, D+7, D+14, D+21)",
    steps: [
      { offset_days: 1, title: "Toque 1 — Retomar contato", message: "Oi {primeiro_nome}! Retomando nossa conversa: como posso te ajudar no próximo passo?", sort_order: 0 },
      { offset_days: 3, title: "Toque 2 — Reforçar benefícios", message: "Oi {primeiro_nome}! Queria reforçar o que faz mais diferença no seu caso. Posso te explicar rapidinho?", sort_order: 1 },
      { offset_days: 7, title: "Toque 3 — Quebrar objeção", message: "Oi {primeiro_nome}! Se o que travou foi prazo ou investimento, tenho alternativas. Quer ver?", sort_order: 2 },
      { offset_days: 14, title: "Toque 4 — Prova social", message: "Oi {primeiro_nome}! Tenho resultados de quem estava no mesmo ponto que você. Posso compartilhar?", sort_order: 3 },
      { offset_days: 21, title: "Toque 5 — Última chamada", message: "Oi {primeiro_nome}! Vou deixar sua proposta em aberto por mais alguns dias. Quer aproveitar?", sort_order: 4 },
    ],
  },
  {
    id: "relacionamento",
    label: "Relacionamento CS — 4 toques (D+7, D+30, D+60, D+90)",
    steps: [
      { offset_days: 7, title: "Toque 1 — Como está sendo?", message: "Oi {primeiro_nome}! Como está sendo sua experiência até aqui? Quero saber se posso ajudar em algo.", sort_order: 0 },
      { offset_days: 30, title: "Toque 2 — Check-in do mês", message: "Oi {primeiro_nome}! Fechando o mês: quais foram os principais avanços? Posso te apoiar em algo?", sort_order: 1 },
      { offset_days: 60, title: "Toque 3 — Ajuste de rota", message: "Oi {primeiro_nome}! Vamos revisar as metas e ajustar a rota juntos?", sort_order: 2 },
      { offset_days: 90, title: "Toque 4 — Resultado do trimestre", message: "Oi {primeiro_nome}! Fechamos um trimestre. Quer marcar uma conversa para revisar os resultados?", sort_order: 3 },
    ],
  },
  {
    id: "longa",
    label: "Longa — 7 toques (D+1 a D+45)",
    steps: [
      { offset_days: 1, title: "Toque 1", message: "Oi {primeiro_nome}! Retomando nossa conversa, tudo bem por aí?", sort_order: 0 },
      { offset_days: 3, title: "Toque 2", message: "Oi {primeiro_nome}! Consegui pensar em uma alternativa que pode fazer sentido para você. Posso te contar?", sort_order: 1 },
      { offset_days: 7, title: "Toque 3", message: "Oi {primeiro_nome}! Alguma dúvida que ficou pendente para decidir?", sort_order: 2 },
      { offset_days: 14, title: "Toque 4", message: "Oi {primeiro_nome}! Tenho um caso parecido com o seu para te mostrar. Quer ver?", sort_order: 3 },
      { offset_days: 21, title: "Toque 5", message: "Oi {primeiro_nome}! Ainda faz sentido retomarmos essa conversa?", sort_order: 4 },
      { offset_days: 30, title: "Toque 6", message: "Oi {primeiro_nome}! Temos novidades por aqui que combinam com o que você buscava.", sort_order: 5 },
      { offset_days: 45, title: "Toque 7 — Encerramento", message: "Oi {primeiro_nome}! Vou encerrar seu acompanhamento por aqui, mas é só me chamar quando quiser retomar.", sort_order: 6 },
    ],
  },
];

export function useZappRulers(
  sectorId?: string | null,
  /** `withContactExtras`: só a tela de réguas precisa dos cadastros para a busca. */
  options: { withContactExtras?: boolean; templatesOnly?: boolean } = {},
) {
  const withContactExtras = !!options.withContactExtras;
  /** `templatesOnly`: o diálogo de iniciar régua só precisa dos modelos, não das réguas em andamento. */
  const templatesOnly = !!options.templatesOnly;
  const { currentUser } = useCurrentUser();
  const accountId = currentUser?.account_id;

  const [templates, setTemplates] = useState<RulerTemplate[]>([]);
  const [enrollments, setEnrollments] = useState<RulerEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  /** E-mails e telefones extras do cadastro, só para a busca da tela. */
  const [contactExtras, setContactExtras] = useState<Record<string, RulerContactExtra>>({});

  const fetchAll = useCallback(async (opts?: { silent?: boolean }) => {
    if (!accountId) return;
    if (!opts?.silent) setLoading(true);
    try {
      const tplQuery = supabase
        .from("zapp_ruler_templates")
        .select("*, steps:zapp_ruler_template_steps(*)")
        .eq("account_id", accountId)
        .order("created_at", { ascending: false });

      const buildEnrQuery = (from: number, to: number) => {
        let q = supabase
          .from("zapp_ruler_enrollments")
          .select("*, touches:zapp_ruler_touches(*)")
          .eq("account_id", accountId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to);
        if (sectorId) q = q.eq("sector_id", sectorId);
        return q;
      };

      const [tplRes, enrRes] = await Promise.all([
        sectorId ? tplQuery.or(`sector_id.eq.${sectorId},sector_id.is.null`) : tplQuery,
        templatesOnly ? Promise.resolve({ data: [], error: null }) : fetchAllRows(buildEnrQuery),
      ]);

      if (tplRes.error) throw tplRes.error;
      if (enrRes.error) throw enrRes.error;

      setTemplates(
        ((tplRes.data || []) as any[]).map((t) => ({
          ...t,
          steps: (t.steps || []).sort((a: any, b: any) => a.sort_order - b.sort_order),
        })) as RulerTemplate[],
      );
      setEnrollments(
        ((enrRes.data || []) as any[]).map((e) => ({
          ...e,
          touches: (e.touches || []).sort((a: any, b: any) => a.sort_order - b.sort_order),
        })) as RulerEnrollment[],
      );
    } catch (err) {
      console.error("[ZappRulers] fetch failed", err);
      toast.error("Erro ao carregar as réguas de relacionamento");
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [accountId, sectorId, templatesOnly]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Chave estável: só refaz a leitura dos cadastros quando muda quem está em régua.
  const contactLinksKey = useMemo(
    () =>
      enrollments
        .map((e) => `${e.id}:${e.lead_id || ""}:${e.client_id || ""}`)
        .sort()
        .join("|"),
    [enrollments],
  );

  useEffect(() => {
    if (!withContactExtras) return;
    let cancelled = false;
    const leadIds = Array.from(new Set(enrollments.map((e) => e.lead_id).filter(Boolean))) as string[];
    const clientIds = Array.from(new Set(enrollments.map((e) => e.client_id).filter(Boolean))) as string[];
    if (!leadIds.length && !clientIds.length) {
      setContactExtras({});
      return;
    }
    (async () => {
      try {
        const [leadRows, clientRows] = await Promise.all([
          Promise.all(
            chunk(leadIds, 150).map((ids) =>
              supabase
                .from("leads")
                .select("id, full_name, company_name, email, emails, phone, additional_phones")
                .in("id", ids),
            ),
          ),
          Promise.all(
            chunk(clientIds, 150).map((ids) =>
              supabase.from("clients").select("id, full_name, company_name, emails").in("id", ids),
            ),
          ),
        ]);
        if (cancelled) return;
        const byLead = new Map<string, any>();
        const byClient = new Map<string, any>();
        for (const res of leadRows) for (const row of (res.data || []) as any[]) byLead.set(row.id, row);
        for (const res of clientRows) for (const row of (res.data || []) as any[]) byClient.set(row.id, row);

        const next: Record<string, RulerContactExtra> = {};
        for (const e of enrollments) {
          const lead = e.lead_id ? byLead.get(e.lead_id) : null;
          const client = e.client_id ? byClient.get(e.client_id) : null;
          if (!lead && !client) continue;
          next[e.id] = {
            emails: [
              ...(lead?.email ? [lead.email] : []),
              ...flattenContactList(lead?.emails, ["email", "value", "address"]),
              ...flattenContactList(client?.emails, ["email", "value", "address"]),
            ],
            phones: [
              ...(lead?.phone ? [lead.phone] : []),
              ...flattenContactList(lead?.additional_phones, ["phone", "value", "number"]),
            ],
            names: [lead?.full_name, lead?.company_name, client?.full_name, client?.company_name].filter(Boolean),
          };
        }
        setContactExtras(next);
      } catch (err) {
        // A busca por nome e telefone da régua continua funcionando sem os cadastros.
        console.error("[ZappRulers] contact extras failed", err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactLinksKey, withContactExtras]);

  const saveTemplate = useCallback(
    async (input: {
      id?: string;
      name: string;
      description?: string | null;
      default_auto_send: boolean;
      send_window_start: number;
      send_window_end: number;
      stop_on_reply: boolean;
      steps: RulerTemplateStep[];
    }) => {
      if (!accountId) return null;

      try {
        const base = {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          default_auto_send: input.default_auto_send,
          send_window_start: input.send_window_start,
          send_window_end: input.send_window_end,
          stop_on_reply: input.stop_on_reply,
          updated_at: new Date().toISOString(),
        };

        let templateId = input.id;
        if (templateId) {
          // Edição: nunca reatribuir account_id/sector_id/created_by — isso movia
          // o modelo de setor e o fazia sumir da lista após salvar.
          const { data, error } = await supabase
            .from("zapp_ruler_templates")
            .update(base)
            .eq("id", templateId)
            .select("id");
          if (error) throw error;
          if (!data || data.length === 0) {
            throw new Error("Você não tem permissão para editar esta régua neste setor.");
          }
          const { error: delError } = await supabase
            .from("zapp_ruler_template_steps")
            .delete()
            .eq("template_id", templateId);
          if (delError) throw delError;
        } else {
          const { data, error } = await supabase
            .from("zapp_ruler_templates")
            .insert({
              ...base,
              account_id: accountId,
              sector_id: sectorId || null,
              created_by: currentUser?.id || null,
            })
            .select("id")
            .single();
          if (error) throw error;
          templateId = data.id;
        }

        const steps = input.steps.map((s, idx) => ({
          template_id: templateId!,
          offset_days: Number.isFinite(s.offset_days) ? s.offset_days : 0,
          title: s.title.trim() || `Toque ${idx + 1}`,
          message: s.is_task ? "" : s.message,
          is_task: !!s.is_task,
          sort_order: idx,
        }));

        if (steps.length) {
          const { error } = await supabase.from("zapp_ruler_template_steps").insert(steps);
          if (error) throw error;
        }

        // Atualização otimista: reflete a alteração instantaneamente na lista
        // e no detalhe antes do fetchAll finalizar (sem overlay de loading).
        setTemplates((prev) => {
          const existing = prev.find((t) => t.id === templateId);
          const optimistic: RulerTemplate = {
            ...(existing || {
              account_id: accountId,
              sector_id: sectorId || null,
              created_at: new Date().toISOString(),
              is_active: true,
            }),
            id: templateId!,
            name: base.name,
            description: base.description,
            default_auto_send: base.default_auto_send,
            send_window_start: base.send_window_start,
            send_window_end: base.send_window_end,
            stop_on_reply: base.stop_on_reply,
            steps: input.steps.map((s, idx) => ({
              ...s,
              template_id: templateId!,
              sort_order: idx,
            })),
          };
          const next = prev.filter((t) => t.id !== templateId);
          return [optimistic, ...next];
        });

        await fetchAll({ silent: true });

        const action = input.id ? "atualizada" : "criada";
        toast.success(`Régua "${input.name.trim()}" ${action} com ${steps.length} toque${steps.length === 1 ? "" : "s"}.`);

        return templateId;
      } catch (err: any) {
        console.error("[ZappRulers] save template failed", err);
        toast.error(err?.message || "Erro ao salvar a régua de relacionamento");
        throw err;
      }
    },
    [accountId, sectorId, currentUser?.id, fetchAll],
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      try {
        const { data, error } = await supabase
          .from("zapp_ruler_templates")
          .delete()
          .eq("id", id)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error("Você não tem permissão para excluir esta régua neste setor.");
        }
        await fetchAll();
        toast.success("Régua excluída");
      } catch (err: any) {
        console.error("[ZappRulers] delete template failed", err);
        toast.error(err?.message || "Erro ao excluir a régua");
        throw err;
      }
    },
    [fetchAll],
  );

  const deleteEnrollment = useCallback(
    async (id: string) => {
      try {
        await supabase.from("zapp_ruler_touches").delete().eq("enrollment_id", id);
        const { data, error } = await supabase
          .from("zapp_ruler_enrollments")
          .delete()
          .eq("id", id)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error("Você não tem permissão para excluir esta régua em andamento.");
        }
        setEnrollments((prev) => prev.filter((e) => e.id !== id));
        await fetchAll({ silent: true });
        toast.success("Régua removida do contato");
      } catch (err: any) {
        console.error("[ZappRulers] delete enrollment failed", err);
        toast.error(err?.message || "Erro ao excluir a régua do contato");
        throw err;
      }
    },
    [fetchAll],
  );


  /**
   * As ações abaixo atualizam a tela na hora, sem recarregar a lista inteira:
   * recarregar tudo fechava a régua aberta e voltava para a primeira aba.
   */
  const patchTouch = useCallback((touchId: string, patch: Partial<RulerTouch> | null) => {
    setEnrollments((prev) =>
      prev.map((e) => {
        if (!e.touches.some((t) => t.id === touchId)) return e;
        const touches = patch
          ? e.touches.map((t) => (t.id === touchId ? { ...t, ...patch } : t))
          : e.touches.filter((t) => t.id !== touchId);
        // Mesma regra do banco: sem atividade em aberto, a régua está concluída.
        const stillOpen = touches.some((t) => t.status === "pending");
        return {
          ...e,
          touches,
          status: e.status === "active" && !stillOpen ? "completed" : e.status,
        };
      }),
    );
  }, []);

  const cancelEnrollment = useCallback(
    async (id: string, reason = "cancelada manualmente") => {
      try {
        const { error: touchError } = await supabase
          .from("zapp_ruler_touches")
          .update({ status: "cancelled", last_error: reason })
          .eq("enrollment_id", id)
          .eq("status", "pending");
        if (touchError) throw touchError;
        const { data, error } = await supabase
          .from("zapp_ruler_enrollments")
          .update({ status: "cancelled", cancel_reason: reason })
          .eq("id", id)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("Você não tem permissão para encerrar esta régua.");
        setEnrollments((prev) =>
          prev.map((e) =>
            e.id === id
              ? {
                  ...e,
                  status: "cancelled",
                  cancel_reason: reason,
                  touches: e.touches.map((t) =>
                    t.status === "pending" ? { ...t, status: "cancelled", last_error: reason } : t,
                  ),
                }
              : e,
          ),
        );
        toast.success("Régua encerrada");
      } catch (err: any) {
        console.error("[ZappRulers] cancel enrollment failed", err);
        toast.error(err?.message || "Erro ao encerrar a régua");
        await fetchAll({ silent: true });
      }
    },
    [fetchAll],
  );

  const markTouchDone = useCallback(
    async (touchId: string) => {
      try {
        const sentAt = new Date().toISOString();
        const { data, error } = await supabase
          .from("zapp_ruler_touches")
          .update({ status: "sent", sent_at: sentAt, sent_by: currentUser?.id || null })
          .eq("id", touchId)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("Você não tem permissão para concluir esta atividade.");
        patchTouch(touchId, { status: "sent", sent_at: sentAt });
        toast.success("Atividade concluída");
      } catch (err: any) {
        console.error("[ZappRulers] mark touch done failed", err);
        toast.error(err?.message || "Erro ao concluir a atividade");
        await fetchAll({ silent: true });
      }
    },
    [currentUser?.id, fetchAll, patchTouch],
  );

  const skipTouch = useCallback(
    async (touchId: string) => {
      try {
        const { data, error } = await supabase
          .from("zapp_ruler_touches")
          .update({ status: "cancelled", last_error: "pulado manualmente" })
          .eq("id", touchId)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("Você não tem permissão para pular esta atividade.");
        patchTouch(touchId, { status: "cancelled", last_error: "pulado manualmente" });
      } catch (err: any) {
        console.error("[ZappRulers] skip touch failed", err);
        toast.error(err?.message || "Erro ao pular a atividade");
        await fetchAll({ silent: true });
      }
    },
    [fetchAll, patchTouch],
  );

  /** Remove uma atividade da régua do contato. */
  const deleteTouch = useCallback(
    async (touchId: string) => {
      try {
        const owner = enrollments.find((e) => e.touches.some((t) => t.id === touchId));
        const { data, error } = await supabase
          .from("zapp_ruler_touches")
          .delete()
          .eq("id", touchId)
          .select("id");
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("Você não tem permissão para excluir esta atividade.");
        // Excluir não dispara a conclusão automática; sem mais nada em aberto, conclui aqui.
        if (
          owner &&
          owner.status === "active" &&
          !owner.touches.some((t) => t.id !== touchId && t.status === "pending")
        ) {
          const { error: enrError } = await supabase
            .from("zapp_ruler_enrollments")
            .update({ status: "completed" })
            .eq("id", owner.id)
            .eq("status", "active");
          if (enrError) throw enrError;
        }
        patchTouch(touchId, null);
        toast.success("Atividade excluída");
      } catch (err: any) {
        console.error("[ZappRulers] delete touch failed", err);
        toast.error(err?.message || "Erro ao excluir a atividade");
        await fetchAll({ silent: true });
      }
    },
    [enrollments, fetchAll, patchTouch],
  );

  const activeEnrollments = useMemo(
    () => enrollments.filter((e) => e.status === "active"),
    [enrollments],
  );

  /** Toques manuais que já venceram e ainda esperam ação do atendente. */
  const pendingManualTouches = useMemo(() => {
    const now = Date.now();
    const rows: Array<{ touch: RulerTouch; enrollment: RulerEnrollment }> = [];
    for (const e of enrollments) {
      if (e.status !== "active") continue;
      for (const t of e.touches) {
        if (t.status !== "pending" || t.auto_send) continue;
        if (new Date(t.scheduled_at).getTime() <= now) rows.push({ touch: t, enrollment: e });
      }
    }
    return rows.sort(
      (a, b) => new Date(a.touch.scheduled_at).getTime() - new Date(b.touch.scheduled_at).getTime(),
    );
  }, [enrollments]);

  return {
    loading,
    templates,
    enrollments,
    activeEnrollments,
    pendingManualTouches,
    fetchAll,
    saveTemplate,
    deleteTemplate,
    cancelEnrollment,
    deleteEnrollment,
    markTouchDone,
    skipTouch,
    deleteTouch,
    contactExtras,
  };
}
