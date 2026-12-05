import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary, secondsToHuman, toIso } from "../helpers";

export default defineTool({
  name: "telephony_calls",
  title: "Ligações 3C Plus",
  description:
    "Lista e resume as ligações da 3C Plus (volume, duração, status, qualificação) por período, vendedor, campanha ou telefone." +
    TOTALS_NOTE,
  inputSchema: {
    start_date: z.string().describe("Início do período (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período (YYYY-MM-DD)."),
    agent_name: z.string().nullable().describe("Filtra por nome do vendedor/agente (busca parcial). Use null para todos."),
    campaign_name: z.string().nullable().describe("Filtra por campanha (busca parcial). Use null para todas."),
    direction: z.enum(["inbound", "outbound", "all"]).describe("Direção das ligações."),
    limit: z.number().int().min(1).max(500).describe("Quantidade máxima de ligações detalhadas retornadas (ex.: 100). Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, agent_name, campaign_name, direction, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "vendas");
    const from = offset ?? 0;
    const startIso = toIso(start_date)!;
    const endIso = toIso(end_date, true)!;

    const summary = await rpcSummary(supabase, "mcp_telephony_calls_summary", {
      p_start: startIso,
      p_end: endIso,
      p_agent: agent_name || null,
      p_campaign: campaign_name || null,
      p_direction: direction,
    });

    let query = supabase
      .from("threecplus_call_logs")
      .select(
        "id, agent_name, agent_email, call_type, direction, phone, contact_name, campaign_name, status, qualification_name, duration_seconds, wait_seconds, acw_seconds, started_at, connected_at, ended_at",
      )
      .gte("started_at", startIso)
      .lte("started_at", endIso)
      .order("started_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + limit - 1);

    if (agent_name) query = query.ilike("agent_name", `%${agent_name}%`);
    if (campaign_name) query = query.ilike("campaign_name", `%${campaign_name}%`);
    if (direction !== "all") query = query.eq("direction", direction);

    const { data, error } = await query;
    failIf(error);

    const calls = data ?? [];
    const total = num(summary.total);
    const atendidas = num(summary.atendidas);
    const totalDuration = num(summary.duracao_segundos);
    const page = pageInfo(total, calls.length, from);
    const porVendedor = (summary.por_vendedor ?? []) as {
      vendedor: string;
      ligacoes: number;
      atendidas: number;
      duracao_segundos: number;
    }[];

    return jsonResult({
      periodo: { inicio: start_date, fim: end_date },
      resumo: {
        total_ligacoes: total,
        atendidas,
        taxa_atendimento_pct: total ? Math.round((atendidas / total) * 1000) / 10 : 0,
        tempo_total: secondsToHuman(totalDuration),
        duracao_media_segundos: atendidas ? Math.round(totalDuration / atendidas) : 0,
      },
      por_vendedor: porVendedor.map((v) => ({ ...v, tempo_total: secondsToHuman(num(v.duracao_segundos)) })),
      ...page,
      ligacoes: calls,
      observacao: page.truncado
        ? `Lista cortada: ${calls.length} de ${total} ligações. O resumo e por_vendedor já consideram todas; para as demais, chame de novo com offset=${page.proximo_offset}.`
        : null,
    });
  },
});
