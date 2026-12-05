import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireRhAccess, rpcSummary } from "../helpers";

export default defineTool({
  name: "hr_overview",
  title: "Indicadores de RH",
  description:
    "Retorna quadro de pessoas, admissões, desligamentos e férias sem salários, documentos ou dados pessoais sensíveis." +
    TOTALS_NOTE +
    " Cada lista tem seu próprio corte em paginacao.",
  inputSchema: {
    status: z.enum(["active", "inactive", "all"]).describe("Status dos colaboradores."),
    department: z.string().nullable().describe("Departamento exato; null para todos."),
    include_people: z.boolean().describe("Incluir lista profissional resumida de colaboradores."),
    limit: z.number().int().min(1).max(300).describe("Máximo de registros por bloco. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, department, include_people, limit, offset }, ctx) => {
    const supabase = await requireRhAccess(ctx);
    const from = offset ?? 0;
    const to = from + limit - 1;
    let peopleQuery = supabase.from("hr_collaborators")
      .select("id, full_name, department, position, hire_date, termination_date, employment_type, status, work_model, unit")
      .order("full_name").order("id").range(from, to);
    if (status !== "all") peopleQuery = peopleQuery.eq("status", status);
    if (department) peopleQuery = peopleQuery.eq("department", department);
    const [summary, peopleResult, vacationsResult, admissionsResult, offboardingsResult] = await Promise.all([
      rpcSummary(supabase, "mcp_hr_summary", { p_status: status, p_department: department || null }),
      include_people ? peopleQuery : Promise.resolve({ data: [] as any[], error: null }),
      supabase.from("hr_vacation_requests").select("id, collaborator_id, request_type, start_date, end_date, days_count, status").order("start_date", { ascending: false }).order("id", { ascending: false }).range(from, to),
      supabase.from("hr_admissions").select("id, candidate_name, position_title, department, contract_type, start_date, stage, admitted_at").order("start_date", { ascending: false }).order("id", { ascending: false }).range(from, to),
      supabase.from("hr_offboardings").select("id, collaborator_id, termination_type, last_day_worked, termination_date, notice_type, stage, will_replace, completed_at").order("termination_date", { ascending: false }).order("id", { ascending: false }).range(from, to),
    ]);
    failIf(peopleResult.error); failIf(vacationsResult.error); failIf(admissionsResult.error); failIf(offboardingsResult.error);
    const people = peopleResult.data ?? [];
    const vacations = vacationsResult.data ?? [];
    const admissions = admissionsResult.data ?? [];
    const offboardings = offboardingsResult.data ?? [];
    const paginacao = {
      colaboradores: pageInfo(num(summary.colaboradores), people.length, from, include_people),
      ferias: pageInfo(num(summary.ferias), vacations.length, from),
      admissoes: pageInfo(num(summary.admissoes), admissions.length, from),
      desligamentos: pageInfo(num(summary.desligamentos), offboardings.length, from),
    };
    return jsonResult({
      resumo: {
        colaboradores: num(summary.colaboradores),
        ativos: num(summary.ativos),
        por_departamento: (summary.por_departamento ?? {}) as Record<string, number>,
        ferias: num(summary.ferias),
        admissoes: num(summary.admissoes),
        desligamentos: num(summary.desligamentos),
      },
      truncado: Object.values(paginacao).some((p) => p.truncado),
      paginacao,
      colaboradores: include_people ? people : undefined,
      ferias: vacations,
      admissoes: admissions,
      desligamentos: offboardings,
      privacidade: "Salários, documentos, CPF, RG, endereço, dados médicos e contatos pessoais não são disponibilizados.",
    });
  },
});
