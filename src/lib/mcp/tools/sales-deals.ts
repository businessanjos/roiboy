import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary, toIso } from "../helpers";

export default defineTool({
  name: "sales_deals",
  title: "Negócios do pipeline",
  description:
    "Lista negócios do pipeline comercial com estágio, valor, responsável, status (aberto/ganho/perdido) e motivo de perda, com resumo agregado e por estágio." +
    TOTALS_NOTE +
    " O período filtra por date_field (padrão created_at = data de criação). Para \"vendas do período\" use normalmente date_field=won_at com status=won. Use somente_resumo=true quando só precisar dos números (não devolve a lista nem contatos).",
  inputSchema: {
    start_date: z.string().nullable().describe("Data inicial do período, no campo escolhido em date_field (YYYY-MM-DD). null = sem limite."),
    end_date: z.string().nullable().describe("Data final do período, no campo escolhido em date_field (YYYY-MM-DD). null = sem limite."),
    status: z.enum(["open", "won", "lost", "all"]).describe("Status dos negócios."),
    search: z.string().nullable().describe("Busca parcial no título ou nome do contato. null = sem busca."),
    limit: z.number().int().min(1).max(500).describe("Máximo de negócios retornados na lista (ex.: 100). Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
    date_field: z
      .enum(["created_at", "won_at", "lost_at", "stage_changed_at"])
      .optional()
      .describe(
        "Opcional. Campo de data usado pelo período: created_at (padrão, criação), won_at (data do ganho), lost_at (data da perda) ou stage_changed_at (última mudança de estágio).",
      ),
    somente_resumo: z
      .boolean()
      .optional()
      .describe("Opcional (padrão false). true = devolve só resumo, por_estagio e totais, sem a lista de negócios nem e-mail/telefone."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, status, search, limit, offset, date_field, somente_resumo }, ctx) => {
    const supabase = await requireSector(ctx, "vendas");
    const dateField = date_field ?? "created_at";
    const from = offset ?? 0;
    const startIso = toIso(start_date);
    const endIso = toIso(end_date, true);

    // Resumo sobre todos os negócios do filtro, calculado no banco (RLS do usuário).
    const summary = await rpcSummary(supabase, "mcp_sales_deals_summary", {
      p_start: startIso ?? null,
      p_end: endIso ?? null,
      p_status: status,
      p_search: search || null,
      p_date_field: dateField,
    });

    let deals: any[] = [];
    if (!somente_resumo) {
      let query = supabase
        .from("deals")
        .select(
          "id, title, status, value, entry_value, received_value, contact_name, contact_email, contact_phone, source, is_renewal, probability, expected_close_date, won_at, lost_at, lost_reason, loss_notes, stage_changed_at, created_at, updated_at, stage_id, pipeline_id, responsible_user_id, sdr_user_id, client_id, deal_stages(name), pipelines(name)",
        )
        .is("deleted_at", null)
        .order(dateField, { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(from, from + limit - 1);

      if (startIso) query = query.gte(dateField, startIso);
      if (endIso) query = query.lte(dateField, endIso);
      if (status !== "all") query = query.eq("status", status);
      if (search) query = query.or(`title.ilike.%${search}%,contact_name.ilike.%${search}%`);

      const { data, error } = await query;
      failIf(error);
      deals = (data ?? []) as any[];
    }

    const ganhos = num(summary.ganhos);
    const perdidos = num(summary.perdidos);
    const total = num(summary.total);

    return jsonResult({
      resumo: {
        total,
        ganhos,
        perdidos,
        abertos: num(summary.abertos),
        valor_total: num(summary.valor_total),
        valor_ganho: num(summary.valor_ganho),
        taxa_conversao_pct: ganhos + perdidos > 0 ? Math.round((ganhos / (ganhos + perdidos)) * 1000) / 10 : 0,
      },
      por_estagio: (summary.por_estagio ?? []) as { estagio: string; negocios: number; valor: number }[],
      filtro_data: dateField,
      ...pageInfo(total, deals.length, from, !somente_resumo),
      ...(somente_resumo ? {} : { negocios: deals }),
    });
  },
});
