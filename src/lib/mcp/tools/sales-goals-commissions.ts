import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary, toIso } from "../helpers";

export default defineTool({
  name: "sales_goals_commissions",
  title: "Metas e comissões",
  description:
    "Retorna metas comerciais do período e os lançamentos de comissão por negócio (valor, percentual, status de aprovação e pagamento)." +
    TOTALS_NOTE +
    " Cada lista tem seu próprio corte em paginacao.",
  inputSchema: {
    start_date: z.string().describe("Início do período (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período (YYYY-MM-DD)."),
    include_goals: z.boolean().describe("Incluir metas de vendas do período."),
    include_commissions: z.boolean().describe("Incluir lançamentos de comissão do período."),
    limit: z.number().int().min(1).max(500).describe("Máximo de registros por bloco (ex.: 200). Não afeta os totais."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, include_goals, include_commissions, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "vendas");
    const from = offset ?? 0;
    const startIso = toIso(start_date)!;
    const endIso = toIso(end_date, true)!;

    const payload: Record<string, unknown> = { periodo: { inicio: start_date, fim: end_date } };
    const paginacao: Record<string, ReturnType<typeof pageInfo>> = {};

    const summary =
      include_goals || include_commissions
        ? await rpcSummary(supabase, "mcp_sales_goals_commissions_summary", {
            p_start: start_date,
            p_end: end_date,
            p_start_ts: startIso,
            p_end_ts: endIso,
          })
        : {};

    if (include_goals) {
      const { data, error } = await supabase
        .from("sales_goals")
        .select("id, client_id, goal_amount, currency, period_start, period_end, created_at")
        .gte("period_end", start_date)
        .lte("period_start", end_date)
        .order("period_start", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + limit - 1);
      failIf(error);
      const metas = data ?? [];
      payload.metas = metas;
      payload.metas_total = num(summary.metas_total);
      paginacao.metas = pageInfo(num(summary.metas), metas.length, from);
    }

    if (include_commissions) {
      const { data, error } = await supabase
        .from("commission_deal_entries")
        .select(
          "id, deal_id, deal_title, client_name, deal_value, commission_percent, commission_total, commission_released, commission_pending, commission_status, payment_status, payment_method, approval_status, paid_at, released_at, period_id, plan_id, created_at",
        )
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + limit - 1);
      failIf(error);
      const entradas = data ?? [];
      const c = (summary.comissoes ?? {}) as Record<string, unknown>;
      payload.comissoes = entradas;
      payload.comissoes_resumo = {
        lancamentos: num(c.lancamentos),
        total: num(c.total),
        liberado: num(c.liberado),
        pendente: num(c.pendente),
        valor_negocios: num(c.valor_negocios),
      };
      paginacao.comissoes = pageInfo(num(c.lancamentos), entradas.length, from);
    }

    payload.truncado = Object.values(paginacao).some((p) => p.truncado);
    payload.paginacao = paginacao;
    return jsonResult(payload);
  },
});
