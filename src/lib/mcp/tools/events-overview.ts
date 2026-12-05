import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary, toIso } from "../helpers";

/** Lê todas as linhas ligadas aos eventos da página, em blocos, sem corte silencioso. */
async function fetchAllRows(build: (from: number, to: number) => any): Promise<any[]> {
  const rows: any[] = [];
  const block = 1000;
  for (let page = 0; page < 50; page += 1) {
    const { data, error } = await build(page * block, page * block + block - 1);
    failIf(error);
    rows.push(...(data ?? []));
    if ((data ?? []).length < block) break;
  }
  return rows;
}

export default defineTool({
  name: "events_overview",
  title: "Visão de eventos",
  description:
    "Analisa agenda, confirmações, presença, capacidade, orçamento e custos dos eventos permitidos ao usuário." +
    TOTALS_NOTE,
  inputSchema: {
    start_date: z.string().describe("Início do período (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período (YYYY-MM-DD)."),
    status: z.string().nullable().describe("Status do evento; null para todos."),
    limit: z.number().int().min(1).max(200).describe("Máximo de eventos retornados. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, status, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "eventos");
    const from = offset ?? 0;
    const startIso = toIso(start_date) ?? start_date;
    const endIso = toIso(end_date, true) ?? end_date;

    const summary = await rpcSummary(supabase, "mcp_events_summary", { p_start: startIso, p_end: endIso, p_status: status || null });

    let query = supabase.from("events")
      .select("id, title, description, event_type, scheduled_at, ends_at, duration_minutes, modality, address, status, budget, expected_attendees, max_capacity, category, goals")
      .gte("scheduled_at", startIso).lte("scheduled_at", endIso)
      .order("scheduled_at").order("id").range(from, from + limit - 1);
    if (status) query = query.eq("status", status);
    const eventsResult = await query; failIf(eventsResult.error);
    const events = eventsResult.data ?? []; const ids = events.map((event) => event.id);
    let participants: any[] = []; let costs: any[] = [];
    if (ids.length) {
      [participants, costs] = await Promise.all([
        fetchAllRows((a, b) => supabase.from("event_participants").select("id, event_id, guest_name, rsvp_status, invited_at, rsvp_responded_at").in("event_id", ids).order("id").range(a, b)),
        fetchAllRows((a, b) => supabase.from("event_costs").select("id, event_id, description, category, estimated_value, actual_value, status, supplier, due_date, paid_at").in("event_id", ids).order("id").range(a, b)),
      ]);
    }
    const rows = events.map((event) => {
      const eventParticipants = participants.filter((p) => p.event_id === event.id);
      const eventCosts = costs.filter((c) => c.event_id === event.id);
      return { ...event, participantes: { total: eventParticipants.length, confirmados: eventParticipants.filter((p) => ["confirmed", "attended"].includes(p.rsvp_status)).length, presentes: eventParticipants.filter((p) => p.rsvp_status === "attended").length, lista: eventParticipants }, custos: { estimado: eventCosts.reduce((s, c) => s + Number(c.estimated_value ?? 0), 0), realizado: eventCosts.reduce((s, c) => s + Number(c.actual_value ?? 0), 0), itens: eventCosts } };
    });
    const total = num(summary.eventos);
    const page = pageInfo(total, rows.length, from);
    return jsonResult({
      periodo: { inicio: start_date, fim: end_date },
      resumo: {
        eventos: total,
        participantes: num(summary.participantes),
        confirmados: num(summary.confirmados),
        presentes: num(summary.presentes),
        custo_estimado: num(summary.custo_estimado),
        custo_realizado: num(summary.custo_realizado),
      },
      ...page,
      eventos: rows,
      observacao: page.truncado
        ? `Lista cortada: ${rows.length} de ${total} eventos. O resumo já considera todos; para os demais, chame de novo com offset=${page.proximo_offset}.`
        : null,
    });
  },
});
