CREATE TABLE public.cs_goal_notification_settings (
  account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  notify_reached_consultant boolean NOT NULL DEFAULT true,
  notify_reached_managers boolean NOT NULL DEFAULT true,
  notify_near_consultant boolean NOT NULL DEFAULT true,
  notify_near_managers boolean NOT NULL DEFAULT true,
  near_percent integer NOT NULL DEFAULT 10 CHECK (near_percent IN (5, 10, 20, 50)),
  manager_user_ids uuid[] NOT NULL DEFAULT '{}',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.cs_goal_notification_settings TO authenticated;
GRANT ALL ON public.cs_goal_notification_settings TO service_role;

ALTER TABLE public.cs_goal_notification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Account reads CS goal notification settings"
ON public.cs_goal_notification_settings FOR SELECT TO authenticated
USING (account_id = (SELECT public.get_user_account_id()));

CREATE POLICY "CS managers create goal notification settings"
ON public.cs_goal_notification_settings FOR INSERT TO authenticated
WITH CHECK (account_id = (SELECT public.get_user_account_id()) AND (SELECT public.is_cs_process_editor()));

CREATE POLICY "CS managers update goal notification settings"
ON public.cs_goal_notification_settings FOR UPDATE TO authenticated
USING (account_id = (SELECT public.get_user_account_id()) AND (SELECT public.is_cs_process_editor()))
WITH CHECK (account_id = (SELECT public.get_user_account_id()) AND (SELECT public.is_cs_process_editor()));

-- 0 = longe, 1 = perto da meta, 2 = meta batida. Só o contrato v1 do Clínica Ryka traz meta.
CREATE OR REPLACE FUNCTION public.cs_clinic_goal_state(_revenue numeric, _payload jsonb, _near_percent integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN g.goal IS NULL OR g.goal <= 0 OR _revenue IS NULL THEN 0
    WHEN _revenue >= g.goal THEN 2
    WHEN _revenue >= g.goal * (1 - _near_percent / 100.0) THEN 1
    ELSE 0
  END
  FROM (
    SELECT CASE
      WHEN jsonb_typeof(_payload -> 'version') = 'number'
       AND (_payload ->> 'version')::numeric = 1
       AND jsonb_typeof(_payload -> 'goal_brl') = 'number'
      THEN (_payload ->> 'goal_brl')::numeric
    END AS goal
  ) g
$$;

CREATE OR REPLACE FUNCTION public.notify_cs_clinic_goal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings public.cs_goal_notification_settings%ROWTYPE;
  v_near integer := 10;
  v_new_state integer;
  v_old_state integer := 0;
  v_goal numeric;
  v_client_name text;
  v_consultant uuid;
  v_month text;
  v_month_name text;
  v_link text;
  v_title text;
  v_content text;
  v_type text;
  v_source text;
  v_to_consultant boolean := true;
  v_to_managers boolean := true;
  v_managers uuid[] := '{}';
BEGIN
  IF NEW.source IS DISTINCT FROM 'clinica_ryka' THEN RETURN NEW; END IF;
  IF NEW.period_month <> date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RETURN NEW; END IF;

  SELECT * INTO v_settings FROM public.cs_goal_notification_settings WHERE account_id = NEW.account_id;
  IF FOUND THEN
    v_near := v_settings.near_percent;
    v_managers := v_settings.manager_user_ids;
  END IF;

  v_new_state := public.cs_clinic_goal_state(NEW.revenue_brl, NEW.raw_payload, v_near);
  IF TG_OP = 'UPDATE' THEN
    v_old_state := public.cs_clinic_goal_state(OLD.revenue_brl, OLD.raw_payload, v_near);
  END IF;
  IF v_new_state <= v_old_state THEN RETURN NEW; END IF;

  IF v_new_state = 2 THEN
    v_type := 'cs_goal_reached';
    v_source := 'clinic_goal_reached';
    IF FOUND THEN NULL; END IF;
    v_to_consultant := COALESCE(v_settings.notify_reached_consultant, true);
    v_to_managers := COALESCE(v_settings.notify_reached_managers, true);
  ELSE
    v_type := 'cs_goal_near';
    v_source := 'clinic_goal_near';
    v_to_consultant := COALESCE(v_settings.notify_near_consultant, true);
    v_to_managers := COALESCE(v_settings.notify_near_managers, true);
  END IF;
  IF NOT v_to_consultant AND NOT v_to_managers THEN RETURN NEW; END IF;

  -- Mesma base da tela: cliente não desistente, com contrato ativo que não seja só a licença avulsa.
  SELECT c.full_name, c.responsible_user_id INTO v_client_name, v_consultant
  FROM public.clients c
  WHERE c.id = NEW.client_id
    AND c.account_id = NEW.account_id
    AND COALESCE(c.status::text, '') <> 'churned'
    AND EXISTS (
      SELECT 1 FROM public.client_contracts cc
      LEFT JOIN public.products p ON p.id = cc.product_id
      WHERE cc.client_id = c.id AND cc.status = 'active'
        AND lower(btrim(COALESCE(p.name, ''))) <> 'clinica ryka'
    );
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_goal := (NEW.raw_payload ->> 'goal_brl')::numeric;
  v_month := to_char(NEW.period_month, 'YYYY-MM');
  v_month_name := (ARRAY['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month FROM NEW.period_month)::int];
  v_link := '/clients/checkpoints?view=goals&month=' || v_month;

  IF v_new_state = 2 THEN
    v_title := v_client_name || ' bateu a meta de ' || v_month_name;
    v_content := 'R$ ' || translate(to_char(NEW.revenue_brl, 'FM999,999,999,990.00'), ',.', '.,')
      || ' de R$ ' || translate(to_char(v_goal, 'FM999,999,999,990.00'), ',.', '.,') || '. Hora de parabenizar.';
  ELSE
    v_title := v_client_name || ' está perto da meta de ' || v_month_name;
    v_content := 'Faltam R$ ' || translate(to_char(v_goal - NEW.revenue_brl, 'FM999,999,999,990.00'), ',.', '.,')
      || ' (' || translate(to_char(round(NEW.revenue_brl / v_goal * 100, 1), 'FM990.0'), '.', ',') || '% da meta de R$ '
      || translate(to_char(v_goal, 'FM999,999,999,990.00'), ',.', '.,') || ').';
  END IF;

  INSERT INTO public.notifications (account_id, user_id, type, title, content, link, source_type, source_id, sector_id)
  SELECT NEW.account_id, u.id, v_type, v_title, v_content, v_link, v_source, NEW.client_id, 'operacoes'
  FROM public.users u
  WHERE u.account_id = NEW.account_id
    AND COALESCE(u.is_active, true)
    AND u.id <> '4cd93864-3689-4835-bddf-91e2960e7860'::uuid
    AND ((v_to_consultant AND u.id = v_consultant) OR (v_to_managers AND u.id = ANY (v_managers)))
    AND NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = u.id
        AND n.source_id = NEW.client_id
        AND n.link = v_link
        AND (n.source_type = v_source OR (v_new_state = 1 AND n.source_type = 'clinic_goal_reached'))
    );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'notify_cs_clinic_goal failed: %', SQLERRM;
    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_cs_clinic_goal() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_notify_cs_clinic_goal
AFTER INSERT OR UPDATE OF revenue_brl, raw_payload ON public.client_ryka_stats
FOR EACH ROW EXECUTE FUNCTION public.notify_cs_clinic_goal();