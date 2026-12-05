-- Resumos do servidor MCP calculados no banco, sobre o filtro inteiro (sem limit).
-- SECURITY INVOKER: rodam como o usuário conectado, então RLS, conta e visibilidade
-- valem também para os totais. Somente leitura.

CREATE OR REPLACE FUNCTION public.mcp_sales_deals_summary(
  p_start timestamptz, p_end timestamptz, p_status text, p_search text, p_date_field text DEFAULT 'created_at')
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH f AS (
    SELECT d.status, COALESCE(d.value, 0) AS value, COALESCE(s.name, 'Sem estágio') AS stage
    FROM public.deals d
    LEFT JOIN public.deal_stages s ON s.id = d.stage_id
    CROSS JOIN LATERAL (SELECT CASE COALESCE(p_date_field, 'created_at')
        WHEN 'won_at' THEN d.won_at
        WHEN 'lost_at' THEN d.lost_at
        WHEN 'stage_changed_at' THEN d.stage_changed_at
        ELSE d.created_at END AS ref) r
    WHERE d.deleted_at IS NULL
      AND (SELECT public.user_has_sector_access((SELECT auth.uid()), 'vendas'))
      AND (p_start IS NULL OR r.ref >= p_start)
      AND (p_end IS NULL OR r.ref <= p_end)
      AND (COALESCE(p_status, 'all') = 'all' OR d.status = p_status)
      AND (COALESCE(p_search, '') = '' OR d.title ILIKE '%' || p_search || '%' OR d.contact_name ILIKE '%' || p_search || '%')
  )
  SELECT jsonb_build_object(
    'total', count(*),
    'ganhos', count(*) FILTER (WHERE status = 'won'),
    'perdidos', count(*) FILTER (WHERE status = 'lost'),
    'abertos', count(*) FILTER (WHERE status IS DISTINCT FROM 'won' AND status IS DISTINCT FROM 'lost'),
    'valor_total', COALESCE(sum(value), 0),
    'valor_ganho', COALESCE(sum(value) FILTER (WHERE status = 'won'), 0),
    'por_estagio', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('estagio', stage, 'negocios', n, 'valor', v) ORDER BY n DESC, stage)
      FROM (SELECT stage, count(*) AS n, sum(value) AS v FROM f GROUP BY stage) g), '[]'::jsonb))
  FROM f
$$;

CREATE OR REPLACE FUNCTION public.mcp_telephony_calls_summary(
  p_start timestamptz, p_end timestamptz, p_agent text, p_campaign text, p_direction text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH f AS (
    SELECT COALESCE(c.agent_name, 'Sem agente') AS agent,
           (c.connected_at IS NOT NULL) AS connected,
           COALESCE(c.duration_seconds, 0) AS dur
    FROM public.threecplus_call_logs c
    WHERE (SELECT public.user_has_sector_access((SELECT auth.uid()), 'vendas'))
      AND c.started_at >= p_start AND c.started_at <= p_end
      AND (COALESCE(p_agent, '') = '' OR c.agent_name ILIKE '%' || p_agent || '%')
      AND (COALESCE(p_campaign, '') = '' OR c.campaign_name ILIKE '%' || p_campaign || '%')
      AND (COALESCE(p_direction, 'all') = 'all' OR c.direction = p_direction)
  )
  SELECT jsonb_build_object(
    'total', count(*),
    'atendidas', count(*) FILTER (WHERE connected),
    'duracao_segundos', COALESCE(sum(dur), 0),
    'por_vendedor', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('vendedor', agent, 'ligacoes', n, 'atendidas', a, 'duracao_segundos', d) ORDER BY n DESC, agent)
      FROM (SELECT agent, count(*) AS n, count(*) FILTER (WHERE connected) AS a, sum(dur) AS d FROM f GROUP BY agent) g), '[]'::jsonb))
  FROM f
$$;

CREATE OR REPLACE FUNCTION public.mcp_financial_summary(
  p_start date, p_end date, p_entry_type text, p_status text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH f AS (
    SELECT e.entry_type, COALESCE(e.status, 'não informado') AS status,
           COALESCE(e.amount, 0) AS amount, COALESCE(e.is_conciliated, false) AS conc
    FROM public.financial_entries e
    WHERE (SELECT public.user_has_sector_access((SELECT auth.uid()), 'financeiro'))
      AND e.due_date >= p_start AND e.due_date <= p_end
      AND (COALESCE(p_entry_type, 'all') = 'all' OR e.entry_type = p_entry_type)
      AND (COALESCE(p_status, 'all') = 'all' OR e.status = p_status)
  )
  SELECT jsonb_build_object(
    'lancamentos', count(*),
    'a_receber', COALESCE(sum(amount) FILTER (WHERE entry_type = 'receivable'), 0),
    'a_pagar', COALESCE(sum(amount) FILTER (WHERE entry_type = 'payable'), 0),
    'conciliados', count(*) FILTER (WHERE conc),
    'por_status', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('status', status, 'quantidade', n, 'valor', v) ORDER BY n DESC, status)
      FROM (SELECT status, count(*) AS n, sum(amount) AS v FROM f GROUP BY status) g), '[]'::jsonb))
  FROM f
$$;

CREATE OR REPLACE FUNCTION public.mcp_cs_activity_summary(
  p_start timestamptz, p_end timestamptz, p_client uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH gate AS (SELECT public.user_has_sector_access((SELECT auth.uid()), 'operacoes') AS ok),
  ck AS (
    SELECT COALESCE(c.channel, 'não informado') AS canal
    FROM public.client_checkins c, gate
    WHERE gate.ok AND c.happened_at >= p_start AND c.happened_at <= p_end
      AND (p_client IS NULL OR c.client_id = p_client)
  )
  SELECT jsonb_build_object(
    'checkins', (SELECT count(*) FROM ck),
    'acompanhamentos', (
      SELECT count(*) FROM public.client_followups fu, gate
      WHERE gate.ok AND fu.created_at >= p_start AND fu.created_at <= p_end
        AND (p_client IS NULL OR fu.client_id = p_client)),
    'por_canal', COALESCE((
      SELECT jsonb_object_agg(canal, n) FROM (SELECT canal, count(*) AS n FROM ck GROUP BY canal) g), '{}'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.mcp_marketing_summary(
  p_start date, p_end date, p_project_status text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH gate AS (SELECT public.user_has_sector_access((SELECT auth.uid()), 'marketing') AS ok),
  pr AS (
    SELECT COALESCE(p.budget_planned, 0) AS planned, COALESCE(p.budget_actual, 0) AS actual
    FROM public.marketing_projects p, gate
    WHERE gate.ok AND p.start_date <= p_end
      AND (COALESCE(p_project_status, '') = '' OR p.status = p_project_status)
  ),
  tk AS (
    SELECT COALESCE(t.is_completed, false) AS done
    FROM public.marketing_tasks t, gate
    WHERE gate.ok AND t.due_date >= p_start AND t.due_date <= p_end
  ),
  ct AS (
    SELECT c.status
    FROM public.content_pieces c, gate
    WHERE gate.ok AND c.scheduled_date >= p_start AND c.scheduled_date <= p_end
  )
  SELECT jsonb_build_object(
    'projetos', (SELECT count(*) FROM pr),
    'orcamento_planejado', (SELECT COALESCE(sum(planned), 0) FROM pr),
    'orcamento_realizado', (SELECT COALESCE(sum(actual), 0) FROM pr),
    'tarefas', (SELECT count(*) FROM tk),
    'tarefas_concluidas', (SELECT count(*) FROM tk WHERE done),
    'conteudos', (SELECT count(*) FROM ct),
    'conteudos_publicados', (SELECT count(*) FROM ct WHERE status = 'published'))
$$;

CREATE OR REPLACE FUNCTION public.mcp_events_summary(
  p_start timestamptz, p_end timestamptz, p_status text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH ev AS (
    SELECT e.id
    FROM public.events e
    WHERE (SELECT public.user_has_sector_access((SELECT auth.uid()), 'eventos'))
      AND e.scheduled_at >= p_start AND e.scheduled_at <= p_end
      AND (COALESCE(p_status, '') = '' OR e.status = p_status)
  ),
  pt AS (
    SELECT p.rsvp_status::text AS rsvp
    FROM public.event_participants p JOIN ev ON ev.id = p.event_id
  ),
  cs AS (
    SELECT COALESCE(c.estimated_value, 0) AS est, COALESCE(c.actual_value, 0) AS act
    FROM public.event_costs c JOIN ev ON ev.id = c.event_id
  )
  SELECT jsonb_build_object(
    'eventos', (SELECT count(*) FROM ev),
    'participantes', (SELECT count(*) FROM pt),
    'confirmados', (SELECT count(*) FROM pt WHERE rsvp IN ('confirmed', 'attended')),
    'presentes', (SELECT count(*) FROM pt WHERE rsvp = 'attended'),
    'custo_estimado', (SELECT COALESCE(sum(est), 0) FROM cs),
    'custo_realizado', (SELECT COALESCE(sum(act), 0) FROM cs))
$$;

CREATE OR REPLACE FUNCTION public.mcp_hr_summary(p_status text, p_department text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH gate AS (SELECT public.user_has_sector_access((SELECT auth.uid()), 'rh') AS ok),
  pp AS (
    SELECT c.status, COALESCE(c.department, 'Não informado') AS dep
    FROM public.hr_collaborators c, gate
    WHERE gate.ok
      AND (COALESCE(p_status, 'all') = 'all' OR c.status = p_status)
      AND (COALESCE(p_department, '') = '' OR c.department = p_department)
  )
  SELECT jsonb_build_object(
    'colaboradores', (SELECT count(*) FROM pp),
    'ativos', (SELECT count(*) FROM pp WHERE status = 'active'),
    'por_departamento', COALESCE((
      SELECT jsonb_object_agg(dep, n) FROM (SELECT dep, count(*) AS n FROM pp GROUP BY dep) g), '{}'::jsonb),
    'ferias', (SELECT count(*) FROM public.hr_vacation_requests v, gate WHERE gate.ok),
    'admissoes', (SELECT count(*) FROM public.hr_admissions a, gate WHERE gate.ok),
    'desligamentos', (SELECT count(*) FROM public.hr_offboardings o, gate WHERE gate.ok))
$$;

CREATE OR REPLACE FUNCTION public.mcp_sales_goals_commissions_summary(
  p_start date, p_end date, p_start_ts timestamptz, p_end_ts timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH gate AS (SELECT public.user_has_sector_access((SELECT auth.uid()), 'vendas') AS ok),
  gl AS (
    SELECT COALESCE(g.goal_amount, 0) AS amount
    FROM public.sales_goals g, gate
    WHERE gate.ok AND g.period_end >= p_start AND g.period_start <= p_end
  ),
  cm AS (
    SELECT COALESCE(e.commission_total, 0) AS total, COALESCE(e.commission_released, 0) AS released,
           COALESCE(e.commission_pending, 0) AS pending, COALESCE(e.deal_value, 0) AS deal_value
    FROM public.commission_deal_entries e, gate
    WHERE gate.ok AND e.created_at >= p_start_ts AND e.created_at <= p_end_ts
  )
  SELECT jsonb_build_object(
    'metas', (SELECT count(*) FROM gl),
    'metas_total', (SELECT COALESCE(sum(amount), 0) FROM gl),
    'comissoes', (SELECT jsonb_build_object(
      'lancamentos', count(*),
      'total', COALESCE(sum(total), 0),
      'liberado', COALESCE(sum(released), 0),
      'pendente', COALESCE(sum(pending), 0),
      'valor_negocios', COALESCE(sum(deal_value), 0)) FROM cm))
$$;

CREATE OR REPLACE FUNCTION public.mcp_clients_contracts_summary(
  p_status text, p_search text, p_exclude uuid[], p_expiring_before date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH f AS (
    SELECT k.status, COALESCE(k.value, 0) AS value
    FROM public.client_contracts k
    JOIN public.clients c ON c.id = k.client_id
    WHERE (SELECT public.user_has_sector_access((SELECT auth.uid()), 'operacoes'))
      AND (COALESCE(p_status, 'all') = 'all' OR c.status::text = p_status)
      AND (COALESCE(p_search, '') = '' OR c.full_name ILIKE '%' || p_search || '%' OR c.company_name ILIKE '%' || p_search || '%')
      AND (p_exclude IS NULL OR c.id <> ALL (p_exclude))
      AND (p_expiring_before IS NULL OR k.end_date <= p_expiring_before)
  )
  SELECT jsonb_build_object(
    'contratos', count(*),
    'contratos_ativos', count(*) FILTER (WHERE status = 'active'),
    'valor_contratos', COALESCE(sum(value), 0),
    'valor_contratos_ativos', COALESCE(sum(value) FILTER (WHERE status = 'active'), 0))
  FROM f
$$;

REVOKE EXECUTE ON FUNCTION
  public.mcp_sales_deals_summary(timestamptz, timestamptz, text, text, text),
  public.mcp_telephony_calls_summary(timestamptz, timestamptz, text, text, text),
  public.mcp_financial_summary(date, date, text, text),
  public.mcp_cs_activity_summary(timestamptz, timestamptz, uuid),
  public.mcp_marketing_summary(date, date, text),
  public.mcp_events_summary(timestamptz, timestamptz, text),
  public.mcp_hr_summary(text, text),
  public.mcp_sales_goals_commissions_summary(date, date, timestamptz, timestamptz),
  public.mcp_clients_contracts_summary(text, text, uuid[], date)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.mcp_sales_deals_summary(timestamptz, timestamptz, text, text, text),
  public.mcp_telephony_calls_summary(timestamptz, timestamptz, text, text, text),
  public.mcp_financial_summary(date, date, text, text),
  public.mcp_cs_activity_summary(timestamptz, timestamptz, uuid),
  public.mcp_marketing_summary(date, date, text),
  public.mcp_events_summary(timestamptz, timestamptz, text),
  public.mcp_hr_summary(text, text),
  public.mcp_sales_goals_commissions_summary(date, date, timestamptz, timestamptz),
  public.mcp_clients_contracts_summary(text, text, uuid[], date)
TO authenticated, service_role;