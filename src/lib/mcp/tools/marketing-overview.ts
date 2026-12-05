import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary } from "../helpers";

export default defineTool({
  name: "marketing_overview",
  title: "Projetos e conteúdo de Marketing",
  description:
    "Analisa projetos, tarefas e calendário de conteúdo de Marketing dentro das permissões do usuário." +
    TOTALS_NOTE +
    " Cada lista tem seu próprio corte em paginacao.",
  inputSchema: {
    start_date: z.string().describe("Início do período (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período (YYYY-MM-DD)."),
    project_status: z.string().nullable().describe("Status de projeto; null para todos."),
    limit: z.number().int().min(1).max(300).describe("Máximo de registros por bloco. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, project_status, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "marketing");
    const from = offset ?? 0;
    const to = from + limit - 1;
    let projectsQuery = supabase.from("marketing_projects")
      .select("id, name, description, status, start_date, target_date, budget_planned, budget_actual, owner_user_id")
      .lte("start_date", end_date).order("target_date").order("id").range(from, to);
    if (project_status) projectsQuery = projectsQuery.eq("status", project_status);
    const [summary, projectsResult, tasksResult, contentResult] = await Promise.all([
      rpcSummary(supabase, "mcp_marketing_summary", { p_start: start_date, p_end: end_date, p_project_status: project_status || null }),
      projectsQuery,
      supabase.from("marketing_tasks").select("id, title, description, priority, status, due_date, is_completed, completed_at, assignee_id").gte("due_date", start_date).lte("due_date", end_date).order("due_date").order("id").range(from, to),
      supabase.from("content_pieces").select("id, title, platform, format, scheduled_date, status, hook, cta, published_url, talent_id, pillar_id").gte("scheduled_date", start_date).lte("scheduled_date", end_date).order("scheduled_date").order("id").range(from, to),
    ]);
    failIf(projectsResult.error); failIf(tasksResult.error); failIf(contentResult.error);
    const projects = projectsResult.data ?? []; const tasks = tasksResult.data ?? []; const content = contentResult.data ?? [];
    const paginacao = {
      projetos: pageInfo(num(summary.projetos), projects.length, from),
      tarefas: pageInfo(num(summary.tarefas), tasks.length, from),
      conteudos: pageInfo(num(summary.conteudos), content.length, from),
    };
    const truncado = paginacao.projetos.truncado || paginacao.tarefas.truncado || paginacao.conteudos.truncado;
    return jsonResult({
      periodo: { inicio: start_date, fim: end_date },
      resumo: {
        projetos: num(summary.projetos),
        orcamento_planejado: num(summary.orcamento_planejado),
        orcamento_realizado: num(summary.orcamento_realizado),
        tarefas: num(summary.tarefas),
        tarefas_concluidas: num(summary.tarefas_concluidas),
        conteudos: num(summary.conteudos),
        conteudos_publicados: num(summary.conteudos_publicados),
      },
      truncado,
      paginacao,
      projetos: projects, tarefas: tasks, conteudos: content,
      observacao: truncado ? "Listas cortadas pelo limit; o resumo já considera o período inteiro. Use offset (ver paginacao) para as próximas páginas." : null,
    });
  },
});
