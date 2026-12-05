import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, pageInfo, requireSector } from "../helpers";

export default defineTool({
  name: "tasks_overview",
  title: "Atividades e pendências",
  description:
    "Lista e resume atividades internas permitidas ao usuário, com responsáveis, prazos, prioridades e vínculos." +
    TOTALS_NOTE,
  inputSchema: {
    start_date: z.string().nullable().describe("Prazo inicial (YYYY-MM-DD); null sem limite."),
    end_date: z.string().nullable().describe("Prazo final (YYYY-MM-DD); null sem limite."),
    status: z.enum(["pending", "in_progress", "done", "overdue", "cancelled", "all"]).describe("Status da atividade."),
    assigned_to: z.string().uuid().nullable().describe("Responsável específico; null para todos os permitidos."),
    limit: z.number().int().min(1).max(300).describe("Máximo de atividades na lista. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, status, assigned_to, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "operacoes");
    const from = offset ?? 0;
    const today = new Date().toISOString().slice(0, 10);

    // Mesmo filtro para a lista e para as contagens do período inteiro.
    const filtered = (query: any) => {
      let q = query;
      if (start_date) q = q.gte("due_date", start_date);
      if (end_date) q = q.lte("due_date", end_date);
      if (status !== "all") q = q.eq("status", status);
      if (assigned_to) q = q.eq("assigned_to", assigned_to);
      return q;
    };
    const head = () => filtered(supabase.from("internal_tasks").select("id", { count: "exact", head: true }));

    const [listResult, doneResult, overdueResult] = await Promise.all([
      filtered(
        supabase.from("internal_tasks").select(
          "id, title, description, status, priority, due_date, due_time, assigned_to, client_id, deal_id, lead_id, activity_type_id, completed_at, created_at, contact_channel",
          { count: "exact" },
        ),
      )
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .range(from, from + limit - 1),
      head().eq("status", "done"),
      head().not("status", "in", "(done,cancelled)").lt("due_date", today),
    ]);
    failIf(listResult.error); failIf(doneResult.error); failIf(overdueResult.error);

    const tasks = listResult.data ?? [];
    const total = listResult.count ?? tasks.length;
    const page = pageInfo(total, tasks.length, from);
    return jsonResult({
      resumo: { atividades: total, concluidas: doneResult.count ?? 0, vencidas: overdueResult.count ?? 0 },
      ...page,
      atividades: tasks,
      observacao: page.truncado
        ? `Lista cortada: ${tasks.length} de ${total} atividades. O resumo já considera todas; para as demais, chame de novo com offset=${page.proximo_offset}.`
        : null,
    });
  },
});
