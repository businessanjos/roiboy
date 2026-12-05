import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary, toIso } from "../helpers";

export default defineTool({
  name: "client_success_activity",
  title: "Atividades de Customer Success",
  description:
    "Resume check-ins e acompanhamentos de clientes por período, canal e tipo, dentro do acesso de Operações." +
    TOTALS_NOTE +
    " Cada lista tem seu próprio corte em paginacao.",
  inputSchema: {
    start_date: z.string().describe("Início do período (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período (YYYY-MM-DD)."),
    client_id: z.string().uuid().nullable().describe("Cliente específico; null para toda a carteira permitida."),
    limit: z.number().int().min(1).max(300).describe("Máximo de registros de cada tipo. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, client_id, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "operacoes");
    const from = offset ?? 0;
    const start = toIso(start_date) ?? start_date;
    const end = toIso(end_date, true) ?? end_date;
    let checkinsQuery = supabase.from("client_checkins")
      .select("id, client_id, user_id, happened_at, initiated_by, channel, kind, summary, source, message_count")
      .gte("happened_at", start).lte("happened_at", end)
      .order("happened_at", { ascending: false }).order("id", { ascending: false })
      .range(from, from + limit - 1);
    let followupsQuery = supabase.from("client_followups")
      .select("id, client_id, user_id, type, title, content, created_at")
      .gte("created_at", start).lte("created_at", end)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(from, from + limit - 1);
    if (client_id) {
      checkinsQuery = checkinsQuery.eq("client_id", client_id);
      followupsQuery = followupsQuery.eq("client_id", client_id);
    }
    const [summary, checkinsResult, followupsResult] = await Promise.all([
      rpcSummary(supabase, "mcp_cs_activity_summary", { p_start: start, p_end: end, p_client: client_id ?? null }),
      checkinsQuery,
      followupsQuery,
    ]);
    failIf(checkinsResult.error); failIf(followupsResult.error);
    const checkins = checkinsResult.data ?? [];
    const followups = followupsResult.data ?? [];
    const paginacao = {
      checkins: pageInfo(num(summary.checkins), checkins.length, from),
      acompanhamentos: pageInfo(num(summary.acompanhamentos), followups.length, from),
    };
    const truncado = paginacao.checkins.truncado || paginacao.acompanhamentos.truncado;
    return jsonResult({
      periodo: { inicio: start_date, fim: end_date },
      resumo: {
        checkins: num(summary.checkins),
        acompanhamentos: num(summary.acompanhamentos),
        por_canal: (summary.por_canal ?? {}) as Record<string, number>,
      },
      truncado,
      paginacao,
      checkins,
      acompanhamentos: followups,
      observacao: truncado ? "Listas cortadas pelo limit; o resumo já considera o período inteiro. Use offset (ver paginacao) para as próximas páginas." : null,
    });
  },
});
