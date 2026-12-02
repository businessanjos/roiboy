CREATE TABLE public.cr_commission_sellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  contact text CHECK (contact IS NULL OR length(contact) <= 200),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cr_commission_sellers_name_idx ON public.cr_commission_sellers (account_id, lower(btrim(name)));
GRANT SELECT, INSERT, UPDATE ON public.cr_commission_sellers TO authenticated;
GRANT ALL ON public.cr_commission_sellers TO service_role;
ALTER TABLE public.cr_commission_sellers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read commission sellers" ON public.cr_commission_sellers FOR SELECT TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));
CREATE POLICY "Managers create commission sellers" ON public.cr_commission_sellers FOR INSERT TO authenticated
  WITH CHECK (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));
CREATE POLICY "Managers update commission sellers" ON public.cr_commission_sellers FOR UPDATE TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))))
  WITH CHECK (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));

CREATE TABLE public.cr_commission_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  external_seller_id uuid REFERENCES public.cr_commission_sellers(id) ON DELETE SET NULL,
  payment_method text CHECK (payment_method IS NULL OR payment_method IN ('pix','cartao','cartao_recorrencia','boleto')),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, deal_id)
);
CREATE INDEX cr_commission_assignments_deal_idx ON public.cr_commission_assignments (deal_id);
CREATE INDEX cr_commission_assignments_seller_idx ON public.cr_commission_assignments (external_seller_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cr_commission_assignments TO authenticated;
GRANT ALL ON public.cr_commission_assignments TO service_role;
ALTER TABLE public.cr_commission_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read commission assignments" ON public.cr_commission_assignments FOR SELECT TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));
CREATE POLICY "Managers create commission assignments" ON public.cr_commission_assignments FOR INSERT TO authenticated
  WITH CHECK (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));
CREATE POLICY "Managers update commission assignments" ON public.cr_commission_assignments FOR UPDATE TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))))
  WITH CHECK (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));
CREATE POLICY "Managers delete commission assignments" ON public.cr_commission_assignments FOR DELETE TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.cr_commission_touch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_TABLE_NAME = 'cr_commission_assignments' THEN
    NEW.updated_by := COALESCE(public.get_current_user_id(), NEW.updated_by);
  ELSIF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(public.get_current_user_id(), NEW.created_by);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cr_commission_sellers_touch BEFORE INSERT OR UPDATE ON public.cr_commission_sellers
  FOR EACH ROW EXECUTE FUNCTION public.cr_commission_touch();
CREATE TRIGGER cr_commission_assignments_touch BEFORE INSERT OR UPDATE ON public.cr_commission_assignments
  FOR EACH ROW EXECUTE FUNCTION public.cr_commission_touch();

CREATE TABLE public.cr_commission_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  recipient_key text NOT NULL,
  recipient_name text NOT NULL,
  is_external boolean NOT NULL DEFAULT false,
  month text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  active_clinics integer NOT NULL DEFAULT 0,
  rate_percent numeric(5,2) NOT NULL DEFAULT 0,
  base_cents bigint NOT NULL DEFAULT 0,
  commission_cents bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'em_apuracao' CHECK (status IN ('arquivado','em_apuracao','aprovada','paga','conciliada')),
  approved_by uuid, approved_at timestamptz,
  paid_by uuid, paid_at timestamptz,
  reconciled_by uuid, reconciled_at timestamptz,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, recipient_key, month)
);
CREATE INDEX cr_commission_periods_month_idx ON public.cr_commission_periods (account_id, month);
GRANT SELECT ON public.cr_commission_periods TO authenticated;
GRANT ALL ON public.cr_commission_periods TO service_role;
ALTER TABLE public.cr_commission_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers or own commission periods" ON public.cr_commission_periods FOR SELECT TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (
    (SELECT public.can_manage_spiff_payments((SELECT auth.uid())))
    OR ((SELECT public.can_view_pay_portfolio()) AND recipient_key = 'user:' || (SELECT public.get_current_user_id())::text)
  ));

CREATE TABLE public.cr_commission_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  charge_key text NOT NULL,
  recipient_key text NOT NULL,
  recipient_name text NOT NULL,
  is_external boolean NOT NULL DEFAULT false,
  competence_month text NOT NULL CHECK (competence_month ~ '^\d{4}-\d{2}$'),
  paid_on date,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  clinic_name text NOT NULL,
  contract_kind text,
  payment_method text NOT NULL CHECK (payment_method IN ('pix','cartao','cartao_recorrencia','boleto')),
  method_source text NOT NULL DEFAULT 'padrao',
  kind text NOT NULL DEFAULT 'pagamento' CHECK (kind IN ('pagamento','pix_integral','estorno')),
  base_cents bigint NOT NULL,
  rate_percent numeric(5,2) NOT NULL,
  commission_cents bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, charge_key)
);
CREATE INDEX cr_commission_entries_period_idx ON public.cr_commission_entries (account_id, competence_month, recipient_key);
CREATE INDEX cr_commission_entries_deal_idx ON public.cr_commission_entries (deal_id);
GRANT SELECT ON public.cr_commission_entries TO authenticated;
GRANT ALL ON public.cr_commission_entries TO service_role;
ALTER TABLE public.cr_commission_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers or own commission entries" ON public.cr_commission_entries FOR SELECT TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (
    (SELECT public.can_manage_spiff_payments((SELECT auth.uid())))
    OR ((SELECT public.can_view_pay_portfolio()) AND recipient_key = 'user:' || (SELECT public.get_current_user_id())::text)
  ));

-- Fechamento do mês: só a gestão, uma transição por vez, com registro de quem fez.
CREATE OR REPLACE FUNCTION public.cr_commission_set_status(_period_id uuid, _action text, _note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p public.cr_commission_periods%ROWTYPE;
  me uuid := public.get_current_user_id();
  note_value text := NULLIF(btrim(COALESCE(_note, '')), '');
BEGIN
  IF me IS NULL OR NOT COALESCE(public.can_manage_spiff_payments(auth.uid()), false) THEN
    RAISE EXCEPTION 'Só a gestão fecha a comissão.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.cr_commission_periods
   WHERE id = _period_id AND account_id = public.get_current_user_account_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Apuração não encontrada.'; END IF;
  IF _action = 'approve' AND p.status = 'em_apuracao' THEN
    UPDATE public.cr_commission_periods SET status = 'aprovada', approved_by = me, approved_at = now(), note = COALESCE(note_value, note), updated_at = now() WHERE id = p.id;
    RETURN 'aprovada';
  ELSIF _action = 'unapprove' AND p.status = 'aprovada' THEN
    UPDATE public.cr_commission_periods SET status = 'em_apuracao', approved_by = NULL, approved_at = NULL, note = COALESCE(note_value, note), updated_at = now() WHERE id = p.id;
    RETURN 'em_apuracao';
  ELSIF _action = 'pay' AND p.status = 'aprovada' THEN
    UPDATE public.cr_commission_periods SET status = 'paga', paid_by = me, paid_at = now(), note = COALESCE(note_value, note), updated_at = now() WHERE id = p.id;
    RETURN 'paga';
  ELSIF _action = 'reconcile' AND p.status = 'paga' THEN
    UPDATE public.cr_commission_periods SET status = 'conciliada', reconciled_by = me, reconciled_at = now(), note = COALESCE(note_value, note), updated_at = now() WHERE id = p.id;
    RETURN 'conciliada';
  END IF;
  RAISE EXCEPTION 'Esta etapa não está disponível para a situação atual.';
END $$;
REVOKE EXECUTE ON FUNCTION public.cr_commission_set_status(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cr_commission_set_status(uuid, text, text) TO authenticated, service_role;

-- Grava a apuração calculada pelo servidor. Meses aprovados, pagos ou conciliados nunca são tocados.
CREATE OR REPLACE FUNCTION public.cr_commission_apply(_account_id uuid, _periods jsonb, _entries jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  removed integer; written integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cr_commission:' || _account_id::text));

  DELETE FROM public.cr_commission_entries e
   WHERE e.account_id = _account_id
     AND NOT EXISTS (SELECT 1 FROM public.cr_commission_periods p
                      WHERE p.account_id = e.account_id AND p.recipient_key = e.recipient_key
                        AND p.month = e.competence_month AND p.status IN ('aprovada','paga','conciliada'))
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x WHERE x->>'charge_key' = e.charge_key);
  GET DIAGNOSTICS removed = ROW_COUNT;

  INSERT INTO public.cr_commission_entries AS e
    (account_id, charge_key, recipient_key, recipient_name, is_external, competence_month, paid_on, deal_id, clinic_name,
     contract_kind, payment_method, method_source, kind, base_cents, rate_percent, commission_cents)
  SELECT _account_id, x.charge_key, x.recipient_key, x.recipient_name, COALESCE(x.is_external, false), x.competence_month, x.paid_on,
         (SELECT d.id FROM public.deals d WHERE d.id = x.deal_id AND d.account_id = _account_id),
         x.clinic_name, x.contract_kind, x.payment_method, COALESCE(x.method_source, 'padrao'), COALESCE(x.kind, 'pagamento'),
         x.base_cents, x.rate_percent, x.commission_cents
    FROM jsonb_to_recordset(_entries) AS x(charge_key text, recipient_key text, recipient_name text, is_external boolean,
         competence_month text, paid_on date, deal_id uuid, clinic_name text, contract_kind text, payment_method text,
         method_source text, kind text, base_cents bigint, rate_percent numeric, commission_cents bigint)
   WHERE NOT EXISTS (SELECT 1 FROM public.cr_commission_periods p
                      WHERE p.account_id = _account_id AND p.recipient_key = x.recipient_key
                        AND p.month = x.competence_month AND p.status IN ('aprovada','paga','conciliada'))
     AND NOT EXISTS (SELECT 1 FROM public.cr_commission_entries old
                       JOIN public.cr_commission_periods p ON p.account_id = old.account_id AND p.recipient_key = old.recipient_key
                        AND p.month = old.competence_month AND p.status IN ('aprovada','paga','conciliada')
                      WHERE old.account_id = _account_id AND old.charge_key = x.charge_key)
  ON CONFLICT (account_id, charge_key) DO UPDATE SET
    recipient_key = EXCLUDED.recipient_key, recipient_name = EXCLUDED.recipient_name, is_external = EXCLUDED.is_external,
    competence_month = EXCLUDED.competence_month, paid_on = EXCLUDED.paid_on, deal_id = EXCLUDED.deal_id, clinic_name = EXCLUDED.clinic_name,
    contract_kind = EXCLUDED.contract_kind, payment_method = EXCLUDED.payment_method, method_source = EXCLUDED.method_source, kind = EXCLUDED.kind,
    base_cents = EXCLUDED.base_cents, rate_percent = EXCLUDED.rate_percent, commission_cents = EXCLUDED.commission_cents, updated_at = now();
  GET DIAGNOSTICS written = ROW_COUNT;

  DELETE FROM public.cr_commission_periods p
   WHERE p.account_id = _account_id AND p.status IN ('em_apuracao','arquivado')
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_periods) x
                      WHERE x->>'recipient_key' = p.recipient_key AND x->>'month' = p.month);

  INSERT INTO public.cr_commission_periods AS p
    (account_id, recipient_key, recipient_name, is_external, month, active_clinics, rate_percent, base_cents, commission_cents, status)
  SELECT _account_id, x.recipient_key, x.recipient_name, COALESCE(x.is_external, false), x.month, x.active_clinics, x.rate_percent,
         x.base_cents, x.commission_cents, CASE WHEN x.status = 'arquivado' THEN 'arquivado' ELSE 'em_apuracao' END
    FROM jsonb_to_recordset(_periods) AS x(recipient_key text, recipient_name text, is_external boolean, month text,
         active_clinics integer, rate_percent numeric, base_cents bigint, commission_cents bigint, status text)
  ON CONFLICT (account_id, recipient_key, month) DO UPDATE SET
    recipient_name = EXCLUDED.recipient_name, is_external = EXCLUDED.is_external, active_clinics = EXCLUDED.active_clinics,
    rate_percent = EXCLUDED.rate_percent, base_cents = EXCLUDED.base_cents, commission_cents = EXCLUDED.commission_cents,
    status = EXCLUDED.status, updated_at = now()
  WHERE p.status IN ('em_apuracao','arquivado');

  RETURN jsonb_build_object('entries', written, 'removed', removed);
END $$;
REVOKE EXECUTE ON FUNCTION public.cr_commission_apply(uuid, jsonb, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cr_commission_apply(uuid, jsonb, jsonb) TO service_role;