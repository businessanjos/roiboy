// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { pgliteSupabase } from "./pgliteSupabase";

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock("../supabase", () => ({ supabaseForUser: () => holder.client }));

import salesDeals from "../tools/sales-deals";
import telephonyCalls from "../tools/telephony-calls";
import financialOverview from "../tools/financial-overview";
import tasksOverview from "../tools/tasks-overview";
import zappConversations from "../tools/zapp-conversations";
import zappMessages from "../tools/zapp-messages";
import eventsOverview from "../tools/events-overview";
import clientSuccessActivity from "../tools/client-success-activity";
import marketingOverview from "../tools/marketing-overview";
import hrOverview from "../tools/hr-overview";
import salesGoalsCommissions from "../tools/sales-goals-commissions";
import clientsPortfolio from "../tools/clients-portfolio";

const UA = "00000000-0000-0000-0000-00000000000a"; // todos os setores
const UB = "00000000-0000-0000-0000-00000000000b"; // vendas, sem o funil 2
const UC = "00000000-0000-0000-0000-00000000000c"; // sem vendas
const P1 = "00000000-0000-0000-0000-0000000000f1";
const P2 = "00000000-0000-0000-0000-0000000000f2";
const CONV = "00000000-0000-0000-0000-0000000000c1";
const YEAR = { start_date: "2026-01-01", end_date: "2026-12-31" };

let db: PGlite;
let uid = UA;
const ctx = () =>
  ({
    isAuthenticated: () => true,
    getUserId: () => uid,
    getUserEmail: () => "rh@anjosbusiness.com.br",
    getToken: () => "token-de-teste",
  }) as any;

async function as(user: string) {
  uid = user;
  await db.exec(`SET test.uid='${user}'`);
}
async function admin<T = any>(sql: string): Promise<T[]> {
  await db.exec("RESET ROLE");
  const r = await db.query<T>(sql);
  await db.exec("SET ROLE authenticated");
  return r.rows;
}
async function call(tool: any, args: Record<string, unknown>) {
  const result = await tool.handler(args, ctx());
  return result.structuredContent as Record<string, any>;
}

beforeAll(async () => {
  db = new PGlite();
  const uuid = (k: number) => `('00000000-0000-0000-00${String(k).padStart(2, "0")}-' || lpad(g::text,12,'0'))::uuid`;
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE TABLE sector_access(auth_user_id uuid, sector_id text);
    CREATE TABLE blocked_pipelines(auth_user_id uuid, pipeline_id uuid);
    CREATE FUNCTION public.user_has_sector_access(_auth_user_id uuid, _sector_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
      $$ SELECT EXISTS (SELECT 1 FROM public.sector_access s WHERE s.auth_user_id=_auth_user_id AND s.sector_id=_sector_id) $$;

    CREATE TABLE deal_stages(id uuid PRIMARY KEY, name text);
    CREATE TABLE deals(id uuid PRIMARY KEY, title text, status text, value numeric, contact_name text, contact_email text, contact_phone text,
      stage_id uuid, pipeline_id uuid, won_at timestamptz, lost_at timestamptz, stage_changed_at timestamptz, created_at timestamptz, deleted_at timestamptz);
    CREATE TABLE threecplus_call_logs(id uuid PRIMARY KEY, agent_name text, campaign_name text, direction text, duration_seconds int, started_at timestamptz, connected_at timestamptz);
    CREATE TABLE financial_entries(id uuid PRIMARY KEY, entry_type text, status text, amount numeric, due_date date, is_conciliated boolean);
    CREATE TABLE internal_tasks(id uuid PRIMARY KEY, status text, due_date date, assigned_to uuid);
    CREATE TABLE zapp_conversations(id uuid PRIMARY KEY, contact_name text, phone_e164 text, is_group boolean, last_message_at timestamptz);
    CREATE TABLE zapp_messages(id uuid PRIMARY KEY, zapp_conversation_id uuid, direction text, sent_at timestamptz, deleted_at timestamptz);
    CREATE TABLE client_checkins(id uuid PRIMARY KEY, client_id uuid, channel text, happened_at timestamptz);
    CREATE TABLE client_followups(id uuid PRIMARY KEY, client_id uuid, created_at timestamptz);
    CREATE TABLE marketing_projects(id uuid PRIMARY KEY, status text, start_date date, target_date date, budget_planned numeric, budget_actual numeric);
    CREATE TABLE marketing_tasks(id uuid PRIMARY KEY, due_date date, is_completed boolean);
    CREATE TABLE content_pieces(id uuid PRIMARY KEY, scheduled_date date, status text);
    CREATE TABLE events(id uuid PRIMARY KEY, status text, scheduled_at timestamptz);
    CREATE TABLE event_participants(id uuid PRIMARY KEY, event_id uuid, rsvp_status text);
    CREATE TABLE event_costs(id uuid PRIMARY KEY, event_id uuid, estimated_value numeric, actual_value numeric);
    CREATE TABLE hr_collaborators(id uuid PRIMARY KEY, full_name text, department text, status text);
    CREATE TABLE hr_vacation_requests(id uuid PRIMARY KEY, start_date date);
    CREATE TABLE hr_admissions(id uuid PRIMARY KEY, start_date date);
    CREATE TABLE hr_offboardings(id uuid PRIMARY KEY, termination_date date);
    CREATE TABLE sales_goals(id uuid PRIMARY KEY, goal_amount numeric, period_start date, period_end date);
    CREATE TABLE commission_deal_entries(id uuid PRIMARY KEY, commission_total numeric, commission_released numeric, commission_pending numeric, deal_value numeric, created_at timestamptz);
    CREATE TABLE clients(id uuid PRIMARY KEY, full_name text, company_name text, status text);
    CREATE TABLE client_contracts(id uuid PRIMARY KEY, client_id uuid, product_id uuid, status text, value numeric, end_date date);
    CREATE TABLE products(id uuid PRIMARY KEY, name text);
  `);
  await db.exec(readFileSync("drizzle/migrations/0134_mcp_period_summaries.sql", "utf8"));
  await db.exec(`
    INSERT INTO sector_access SELECT '${UA}', s FROM unnest(ARRAY['vendas','operacoes','financeiro','marketing','eventos','rh','royzapp']) s;
    INSERT INTO sector_access VALUES ('${UB}','vendas'), ('${UC}','operacoes');
    INSERT INTO blocked_pipelines VALUES ('${UB}','${P2}');

    INSERT INTO deal_stages VALUES ('00000000-0000-0000-0000-0000000000e1','Proposta'), ('00000000-0000-0000-0000-0000000000e2','Reunião');
    -- 60 negócios criados em 2026, 5 criados em 2025 e ganhos em 2026, 1 excluído.
    INSERT INTO deals SELECT ${uuid(1)}, 'Negócio ' || g,
        CASE g % 3 WHEN 0 THEN 'won' WHEN 1 THEN 'lost' ELSE 'open' END, g * 100,
        CASE WHEN g % 5 = 0 THEN 'Maria Especial' ELSE 'Contato ' || g END, 'c' || g || '@teste.qa', '+55119999900' || g,
        CASE WHEN g % 10 = 0 THEN NULL WHEN g % 2 = 0 THEN '00000000-0000-0000-0000-0000000000e1'::uuid ELSE '00000000-0000-0000-0000-0000000000e2'::uuid END,
        CASE WHEN g % 4 = 0 THEN '${P2}'::uuid ELSE '${P1}'::uuid END,
        CASE WHEN g % 3 = 0 THEN '2026-01-01'::timestamptz + g * interval '5 days' + interval '40 days' END,
        CASE WHEN g % 3 = 1 THEN '2026-01-01'::timestamptz + g * interval '5 days' + interval '10 days' END,
        '2026-01-01'::timestamptz + g * interval '5 days' + interval '1 day',
        '2026-01-01'::timestamptz + g * interval '5 days', NULL
      FROM generate_series(1,60) g;
    INSERT INTO deals SELECT ${uuid(1)}, 'Antigo ' || g, 'won', 5000, 'Contato antigo', 'a' || g || '@teste.qa', '+5511888', NULL, '${P1}',
        '2026-02-15'::timestamptz + g * interval '1 hour', NULL, NULL, '2025-06-01'::timestamptz + g * interval '1 day', NULL
      FROM generate_series(61,65) g;
    INSERT INTO deals VALUES ('00000000-0000-0000-0001-000000000099','Excluído','won',999999,'X','x@teste.qa','+55',NULL,'${P1}','2026-03-01','2026-03-01',NULL,'2026-03-01','2026-03-02');

    INSERT INTO threecplus_call_logs SELECT ${uuid(2)}, 'Agente ' || (g % 3), 'Campanha', CASE g % 2 WHEN 0 THEN 'inbound' ELSE 'outbound' END, g * 10,
        '2026-03-01'::timestamptz + g * interval '1 hour', CASE WHEN g % 4 <> 0 THEN '2026-03-01'::timestamptz + g * interval '1 hour' END FROM generate_series(1,30) g;
    INSERT INTO financial_entries SELECT ${uuid(3)}, CASE g % 2 WHEN 0 THEN 'receivable' ELSE 'payable' END,
        CASE g % 3 WHEN 0 THEN 'pending' WHEN 1 THEN 'paid' ELSE 'overdue' END, g * 10.5, '2026-01-01'::date + g, g % 5 = 0 FROM generate_series(1,30) g;
    INSERT INTO internal_tasks SELECT ${uuid(4)}, (ARRAY['pending','done','cancelled','in_progress'])[1 + g % 4], '2026-01-01'::date + g * 20, NULL FROM generate_series(1,30) g;
    INSERT INTO zapp_conversations SELECT ${uuid(5)}, 'Contato ' || g, '+5511' || g, g % 6 = 0, '2026-04-01'::timestamptz + g * interval '1 day' FROM generate_series(1,25) g;
    INSERT INTO zapp_messages SELECT ${uuid(6)}, '${CONV}', CASE g % 3 WHEN 0 THEN 'inbound' ELSE 'outbound' END, '2026-04-01'::timestamptz + g * interval '1 minute', NULL FROM generate_series(1,30) g;
    INSERT INTO client_checkins SELECT ${uuid(7)}, NULL, (ARRAY['whatsapp','call',NULL])[1 + g % 3], '2026-05-01'::timestamptz + g * interval '1 day' FROM generate_series(1,25) g;
    INSERT INTO client_followups SELECT ${uuid(8)}, NULL, '2026-05-01'::timestamptz + g * interval '1 day' FROM generate_series(1,12) g;
    INSERT INTO marketing_projects SELECT ${uuid(9)}, 'active', '2026-02-01'::date + g, '2026-06-01'::date + g, g * 1000, g * 700 FROM generate_series(1,8) g;
    INSERT INTO marketing_tasks SELECT ${uuid(10)}, '2026-02-01'::date + g, g % 2 = 0 FROM generate_series(1,15) g;
    INSERT INTO content_pieces SELECT ${uuid(11)}, '2026-02-01'::date + g, CASE WHEN g % 3 = 0 THEN 'published' ELSE 'draft' END FROM generate_series(1,10) g;
    INSERT INTO events SELECT ${uuid(12)}, 'scheduled', '2026-06-01'::timestamptz + g * interval '1 day' FROM generate_series(1,12) g;
    INSERT INTO event_participants SELECT ${uuid(13)}, ('00000000-0000-0000-0012-' || lpad((1 + g % 12)::text,12,'0'))::uuid,
        (ARRAY['pending','confirmed','attended'])[1 + g % 3] FROM generate_series(1,60) g;
    INSERT INTO event_costs SELECT ${uuid(14)}, ('00000000-0000-0000-0012-' || lpad((1 + g % 12)::text,12,'0'))::uuid, g * 100, g * 90 FROM generate_series(1,24) g;
    INSERT INTO hr_collaborators SELECT ${uuid(15)}, 'Pessoa ' || lpad(g::text,2,'0'), (ARRAY['Vendas','CS',NULL])[1 + g % 3], CASE WHEN g % 4 = 0 THEN 'inactive' ELSE 'active' END FROM generate_series(1,15) g;
    INSERT INTO hr_vacation_requests SELECT ${uuid(16)}, '2026-01-01'::date + g FROM generate_series(1,6) g;
    INSERT INTO hr_admissions SELECT ${uuid(17)}, '2026-01-01'::date + g FROM generate_series(1,4) g;
    INSERT INTO hr_offboardings SELECT ${uuid(18)}, '2026-01-01'::date + g FROM generate_series(1,3) g;
    INSERT INTO sales_goals SELECT ${uuid(19)}, g * 10000, '2026-01-01'::date + g * 30, '2026-01-28'::date + g * 30 FROM generate_series(1,6) g;
    INSERT INTO commission_deal_entries SELECT ${uuid(20)}, g * 50, g * 30, g * 20, g * 1000, '2026-07-01'::timestamptz + g * interval '1 day' FROM generate_series(1,14) g;
    INSERT INTO products VALUES ('00000000-0000-0000-0000-0000000000d1','EM');
    INSERT INTO clients SELECT ${uuid(21)}, 'Cliente ' || lpad(g::text,2,'0'), 'Empresa ' || g, CASE WHEN g % 4 = 0 THEN 'churned' ELSE 'active' END FROM generate_series(1,20) g;
    INSERT INTO client_contracts SELECT ${uuid(22)}, ('00000000-0000-0000-0021-' || lpad((1 + g % 20)::text,12,'0'))::uuid, '00000000-0000-0000-0000-0000000000d1',
        CASE WHEN g % 3 = 0 THEN 'ended' ELSE 'active' END, g * 1000, '2027-01-01'::date + g FROM generate_series(1,40) g;

    GRANT USAGE ON SCHEMA public, auth TO authenticated;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
    ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
    CREATE POLICY account ON deals FOR SELECT TO authenticated USING (true);
    CREATE POLICY sector ON deals AS RESTRICTIVE FOR SELECT TO authenticated USING (public.user_has_sector_access(auth.uid(),'vendas'));
    CREATE POLICY pipeline ON deals AS RESTRICTIVE FOR SELECT TO authenticated
      USING (NOT EXISTS (SELECT 1 FROM blocked_pipelines b WHERE b.auth_user_id = auth.uid() AND b.pipeline_id = deals.pipeline_id));
    SET ROLE authenticated;
  `);
  holder.client = pgliteSupabase(db);
  await as(UA);
}, 120_000);

const dealArgs = { ...YEAR, status: "all", search: null };

describe("sales_deals: resumo do período inteiro", { timeout: 60_000 }, () => {
  it("limit=1 e limit=500 devolvem o mesmo resumo e por_estagio; só a lista muda", async () => {
    await as(UA);
    const small = await call(salesDeals, { ...dealArgs, limit: 1 });
    const big = await call(salesDeals, { ...dealArgs, limit: 500 });
    expect(small.resumo).toEqual(big.resumo);
    expect(small.por_estagio).toEqual(big.por_estagio);
    expect(small.resumo).toEqual({ total: 60, ganhos: 20, perdidos: 20, abertos: 20, valor_total: 183000, valor_ganho: 63000, taxa_conversao_pct: 50 });
    expect(small.por_estagio.reduce((s: number, e: any) => s + e.negocios, 0)).toBe(60);
    expect(small.negocios).toHaveLength(1);
    expect(big.negocios).toHaveLength(60);
    expect(small).toMatchObject({ total_no_periodo: 60, devolvidos: 1, truncado: true, proximo_offset: 1, filtro_data: "created_at" });
    expect(big).toMatchObject({ total_no_periodo: 60, devolvidos: 60, truncado: false, proximo_offset: null });
  });

  it("as páginas seguidas por proximo_offset somam total_no_periodo, sem repetir nem pular", async () => {
    await as(UA);
    const ids: string[] = [];
    let offset: number | null = 0;
    let total = 0;
    while (offset !== null) {
      const page = await call(salesDeals, { ...dealArgs, limit: 7, offset });
      total = page.total_no_periodo;
      expect(page.truncado).toBe(page.total_no_periodo > offset + page.devolvidos);
      ids.push(...page.negocios.map((d: any) => d.id));
      offset = page.proximo_offset;
    }
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it("date_field=won_at muda o período considerado; sem date_field vale a criação, como antes", async () => {
    await as(UA);
    const created = await call(salesDeals, { ...YEAR, status: "won", search: null, limit: 500 });
    const won = await call(salesDeals, { ...YEAR, status: "won", search: null, limit: 500, date_field: "won_at" });
    const [{ n: byCreated }] = await admin(`SELECT count(*)::int n FROM deals WHERE deleted_at IS NULL AND status='won' AND created_at >= '2026-01-01' AND created_at <= '2026-12-31T23:59:59.999Z'`);
    const [{ n: byWon }] = await admin(`SELECT count(*)::int n FROM deals WHERE deleted_at IS NULL AND status='won' AND won_at >= '2026-01-01' AND won_at <= '2026-12-31T23:59:59.999Z'`);
    expect(byWon).not.toBe(byCreated);
    expect(created.resumo.total).toBe(byCreated);
    expect(created.filtro_data).toBe("created_at");
    expect(won.resumo.total).toBe(byWon);
    expect(won.filtro_data).toBe("won_at");
    expect(won.negocios).toHaveLength(byWon);
    // Lista sem date_field: mesma ordem e mesmos itens da consulta antiga (criação, mais recentes primeiro).
    const old = await admin<{ id: string }>(`SELECT id FROM deals WHERE deleted_at IS NULL AND created_at >= '2026-01-01' AND created_at <= '2026-12-31T23:59:59.999Z' ORDER BY created_at DESC LIMIT 10`);
    const now = await call(salesDeals, { ...dealArgs, limit: 10 });
    expect(now.negocios.map((d: any) => d.id)).toEqual(old.map((d) => d.id));
  });

  it("status e busca entram no resumo do banco do mesmo jeito que na lista", async () => {
    await as(UA);
    const r = await call(salesDeals, { ...YEAR, status: "lost", search: "Maria", limit: 1 });
    const all = await call(salesDeals, { ...YEAR, status: "lost", search: "Maria", limit: 500 });
    expect(r.resumo).toEqual(all.resumo);
    expect(r.resumo.total).toBe(all.negocios.length);
    expect(r.resumo.total).toBeGreaterThan(1);
    expect(r.resumo.ganhos).toBe(0);
  });

  it("somente_resumo=true não traz lista, e-mail nem telefone", async () => {
    await as(UA);
    const result = await (salesDeals as any).handler({ ...dealArgs, limit: 100, somente_resumo: true }, ctx());
    const text = JSON.stringify(result);
    expect(result.structuredContent.negocios).toBeUndefined();
    expect(text).not.toMatch(/contact_email|contact_phone|@teste\.qa|\+5511/);
    expect(result.structuredContent).toMatchObject({ total_no_periodo: 60, devolvidos: 0, truncado: false, proximo_offset: null });
    expect(result.structuredContent.resumo.total).toBe(60);
  });

  it("quem não vê um funil não o vê nos totais; quem não tem o setor não recebe nada", async () => {
    await as(UB);
    const b = await call(salesDeals, { ...dealArgs, limit: 1 });
    const [{ n, v }] = await admin(`SELECT count(*)::int n, sum(value)::float v FROM deals WHERE deleted_at IS NULL AND pipeline_id='${P1}' AND created_at >= '2026-01-01' AND created_at <= '2026-12-31T23:59:59.999Z'`);
    expect(n).toBe(45);
    expect(b.resumo.total).toBe(n);
    expect(b.resumo.valor_total).toBe(v);
    expect(b.por_estagio.reduce((s: number, e: any) => s + e.negocios, 0)).toBe(n);

    await as(UC);
    await expect(call(salesDeals, { ...dealArgs, limit: 1 })).rejects.toThrow("Sem permissão");
    const direct = await holder.client.rpc("mcp_sales_deals_summary", { p_start: null, p_end: null, p_status: "all", p_search: null, p_date_field: "created_at" });
    expect(direct.data).toMatchObject({ total: 0, valor_total: 0, por_estagio: [] });
    const calls = await holder.client.rpc("mcp_telephony_calls_summary", { p_start: "2026-01-01", p_end: "2026-12-31", p_agent: null, p_campaign: null, p_direction: "all" });
    expect(calls.data).toMatchObject({ total: 0 });
    await as(UA);
  });
});

type Case = {
  name: string;
  tool: any;
  args: Record<string, unknown>;
  max: number;
  pick: (r: any) => unknown;
  whole: (r: any) => number;
  expected: number;
  list?: string;
};
const cases: Case[] = [
  { name: "telephony_calls", tool: telephonyCalls, args: { ...YEAR, agent_name: null, campaign_name: null, direction: "all" }, max: 500, pick: (r) => [r.resumo, r.por_vendedor], whole: (r) => r.resumo.total_ligacoes, expected: 30, list: "ligacoes" },
  { name: "financial_overview", tool: financialOverview, args: { ...YEAR, entry_type: "all", status: "all", include_entries: true }, max: 300, pick: (r) => [r.resumo, r.por_status], whole: (r) => r.resumo.lancamentos, expected: 30, list: "lancamentos" },
  { name: "tasks_overview", tool: tasksOverview, args: { start_date: null, end_date: null, status: "all", assigned_to: null }, max: 300, pick: (r) => r.resumo, whole: (r) => r.resumo.atividades, expected: 30, list: "atividades" },
  { name: "zapp_conversations", tool: zappConversations, args: { start_date: null, end_date: null, search: null, include_groups: true }, max: 200, pick: (r) => r.total, whole: (r) => r.total, expected: 25, list: "conversas" },
  { name: "zapp_messages", tool: zappMessages, args: { conversation_id: CONV, start_date: null, end_date: null }, max: 500, pick: (r) => [r.total, r.recebidas, r.enviadas], whole: (r) => r.recebidas + r.enviadas, expected: 30, list: "mensagens" },
  { name: "events_overview", tool: eventsOverview, args: { ...YEAR, status: null }, max: 200, pick: (r) => r.resumo, whole: (r) => r.resumo.participantes, expected: 60, list: "eventos" },
  { name: "client_success_activity", tool: clientSuccessActivity, args: { ...YEAR, client_id: null }, max: 300, pick: (r) => r.resumo, whole: (r) => r.resumo.checkins + r.resumo.acompanhamentos, expected: 37 },
  { name: "marketing_overview", tool: marketingOverview, args: { ...YEAR, project_status: null }, max: 300, pick: (r) => r.resumo, whole: (r) => r.resumo.projetos + r.resumo.tarefas + r.resumo.conteudos, expected: 33 },
  { name: "hr_overview", tool: hrOverview, args: { status: "all", department: null, include_people: true }, max: 300, pick: (r) => r.resumo, whole: (r) => r.resumo.colaboradores + r.resumo.ferias + r.resumo.admissoes + r.resumo.desligamentos, expected: 28 },
  { name: "sales_goals_commissions", tool: salesGoalsCommissions, args: { ...YEAR, include_goals: true, include_commissions: true }, max: 500, pick: (r) => [r.metas_total, r.comissoes_resumo], whole: (r) => r.comissoes_resumo.lancamentos, expected: 14 },
  { name: "clients_portfolio", tool: clientsPortfolio, args: { status: "all", search: null, expiring_before: null, offset: 0, summary_only: false, include_contracts: true }, max: 1000, pick: (r) => [r.resumo.clientes_total, r.resumo.clientes_por_status, r.resumo.contratos_base_filtrada], whole: (r) => r.resumo.contratos_base_filtrada.contratos, expected: 40, list: "clientes" },
];

describe("demais ferramentas: totais não dependem do limit", { timeout: 60_000 }, () => {
  it.each(cases)("$name: resumo igual com limit=1 e com o limit máximo", async ({ tool, args, max, pick, whole, expected }) => {
    await as(UA);
    const small = await call(tool, { ...args, limit: 1 });
    const big = await call(tool, { ...args, limit: max });
    expect(pick(small)).toEqual(pick(big));
    expect(whole(small)).toBe(expected);
    expect(small.truncado).toBe(true);
    expect(big.truncado).toBe(false);
  });

  it.each(cases.filter((c) => c.list))("$name: páginas por proximo_offset cobrem tudo sem repetir", async ({ tool, args, list }) => {
    await as(UA);
    const ids: string[] = [];
    let offset: number | null = 0;
    let total = 0;
    while (offset !== null) {
      const page = await call(tool, { ...args, limit: 4, offset });
      total = page.total_no_periodo;
      ids.push(...page[list!].map((row: any) => row.id));
      offset = page.proximo_offset;
    }
    expect(total).toBeGreaterThan(4);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it("financeiro: saldo previsto soma todos os lançamentos do período", async () => {
    await as(UA);
    const r = await call(financialOverview, { ...YEAR, entry_type: "all", status: "all", include_entries: false, limit: 1 });
    const [row] = await admin(`SELECT sum(amount) FILTER (WHERE entry_type='receivable')::float rec, sum(amount) FILTER (WHERE entry_type='payable')::float pay FROM financial_entries`);
    expect(r.resumo.a_receber).toBe(row.rec);
    expect(r.resumo.a_pagar).toBe(row.pay);
    expect(r.resumo.saldo_previsto).toBe(row.rec - row.pay);
    expect(r.lancamentos).toBeUndefined();
  });
});
