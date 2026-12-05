import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { OFFSET_DESCRIPTION, TOTALS_NOTE, failIf, jsonResult, num, pageInfo, requireSector, rpcSummary } from "../helpers";

export default defineTool({
  name: "financial_overview",
  title: "Visão financeira",
  description:
    "Analisa fluxo de caixa, contas a pagar e receber e inadimplência sem expor anexos, dados bancários ou credenciais." +
    TOTALS_NOTE,
  inputSchema: {
    start_date: z.string().describe("Início do período por vencimento (YYYY-MM-DD)."),
    end_date: z.string().describe("Fim do período por vencimento (YYYY-MM-DD)."),
    entry_type: z.enum(["receivable", "payable", "all"]).describe("Tipo de lançamento."),
    status: z.enum(["pending", "paid", "overdue", "partially_paid", "cancelled", "all"]).describe("Status financeiro."),
    include_entries: z.boolean().describe("Incluir lista resumida dos lançamentos."),
    limit: z.number().int().min(1).max(300).describe("Máximo de lançamentos detalhados. Não afeta o resumo."),
    offset: z.number().int().min(0).optional().describe(OFFSET_DESCRIPTION),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ start_date, end_date, entry_type, status, include_entries, limit, offset }, ctx) => {
    const supabase = await requireSector(ctx, "financeiro");
    const from = offset ?? 0;

    const summary = await rpcSummary(supabase, "mcp_financial_summary", {
      p_start: start_date,
      p_end: end_date,
      p_entry_type: entry_type,
      p_status: status,
    });

    let entries: any[] = [];
    if (include_entries) {
      let query = supabase.from("financial_entries")
        .select("id, entry_type, description, amount, currency, due_date, payment_date, status, category_id, client_id, supplier_id, installment_number, total_installments, is_conciliated")
        .gte("due_date", start_date).lte("due_date", end_date)
        .order("due_date").order("id")
        .range(from, from + limit - 1);
      if (entry_type !== "all") query = query.eq("entry_type", entry_type);
      if (status !== "all") query = query.eq("status", status);
      const { data, error } = await query;
      failIf(error);
      entries = data ?? [];
    }

    const total = num(summary.lancamentos);
    const aReceber = num(summary.a_receber);
    const aPagar = num(summary.a_pagar);
    const page = pageInfo(total, entries.length, from, include_entries);
    return jsonResult({
      periodo: { inicio: start_date, fim: end_date },
      resumo: { lancamentos: total, a_receber: aReceber, a_pagar: aPagar, saldo_previsto: aReceber - aPagar, conciliados: num(summary.conciliados) },
      por_status: (summary.por_status ?? []) as { status: string; quantidade: number; valor: number }[],
      ...page,
      lancamentos: include_entries ? entries : undefined,
      observacao: page.truncado
        ? `Lista cortada: ${entries.length} de ${total} lançamentos. O resumo já considera todos; para os demais, chame de novo com offset=${page.proximo_offset}.`
        : null,
    });
  },
});
