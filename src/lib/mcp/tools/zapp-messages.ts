import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, pageInfo, requireSector, toIso } from "../helpers";

export default defineTool({
  name: "zapp_messages",
  title: "Mensagens de uma conversa",
  description:
    "Retorna as mensagens de uma conversa do RoyZapp (texto e transcrição de áudio) em ordem cronológica, para análise de atendimento." +
    TOTALS_NOTE,
  inputSchema: {
    conversation_id: z.string().uuid().describe("ID da conversa (obtido em zapp_conversations)."),
    start_date: z.string().nullable().describe("Data inicial (YYYY-MM-DD). null = sem limite."),
    end_date: z.string().nullable().describe("Data final (YYYY-MM-DD). null = sem limite."),
    limit: z.number().int().min(1).max(500).describe("Máximo de mensagens retornadas (ex.: 200). Não afeta os totais."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ conversation_id, start_date, end_date, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "royzapp");
    const from = offset ?? 0;
    const startIso = toIso(start_date);
    const endIso = toIso(end_date, true);

    // Mesmo filtro para a lista e para as contagens do período inteiro.
    const filtered = (query: any) => {
      let q = query.eq("zapp_conversation_id", conversation_id).is("deleted_at", null);
      if (startIso) q = q.gte("sent_at", startIso);
      if (endIso) q = q.lte("sent_at", endIso);
      return q;
    };
    const countDirection = (direction: string) =>
      filtered(supabase.from("zapp_messages").select("id", { count: "exact", head: true })).eq("direction", direction);

    const [listResult, inboundResult, outboundResult] = await Promise.all([
      filtered(
        supabase
          .from("zapp_messages")
          .select(
            "id, direction, content, transcription, message_type, media_type, sender_name, sender_phone, sender_user_id, delivery_status, sent_at",
            { count: "exact" },
          ),
      )
        .order("sent_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + limit - 1),
      countDirection("inbound"),
      countDirection("outbound"),
    ]);
    failIf(listResult.error);
    failIf(inboundResult.error);
    failIf(outboundResult.error);

    const msgs = listResult.data ?? [];
    const total = listResult.count ?? msgs.length;
    return jsonResult({
      conversation_id,
      total,
      recebidas: inboundResult.count ?? 0,
      enviadas: outboundResult.count ?? 0,
      ...pageInfo(total, msgs.length, from),
      mensagens: msgs,
    });
  },
});
