CREATE TABLE public.cr_commission_entry_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  charge_key text NOT NULL,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  clinic_name text NOT NULL,
  recipient_name text NOT NULL,
  competence_month text NOT NULL,
  original_base_cents bigint NOT NULL,
  previous_base_cents bigint NOT NULL,
  new_base_cents bigint,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  created_by uuid,
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.cr_commission_entry_adjustments.new_base_cents IS 'NULL = voltou ao valor informado pelo RykaPay';
CREATE INDEX cr_commission_entry_adjustments_charge_idx ON public.cr_commission_entry_adjustments (account_id, charge_key, created_at);
CREATE INDEX cr_commission_entry_adjustments_deal_idx ON public.cr_commission_entry_adjustments (deal_id);
GRANT SELECT ON public.cr_commission_entry_adjustments TO authenticated;
GRANT ALL ON public.cr_commission_entry_adjustments TO service_role;
ALTER TABLE public.cr_commission_entry_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read commission adjustments" ON public.cr_commission_entry_adjustments FOR SELECT TO authenticated
  USING (account_id = (SELECT public.get_current_user_account_id()) AND (SELECT public.can_manage_spiff_payments((SELECT auth.uid()))));

-- Só administradores corrigem o valor de um lançamento.
CREATE OR REPLACE FUNCTION public.cr_commission_can_adjust()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u
                  WHERE u.auth_user_id = auth.uid()
                    AND (u.role::text IN ('admin','super_admin') OR COALESCE(u.is_also_admin, false)));
$$;
REVOKE EXECUTE ON FUNCTION public.cr_commission_can_adjust() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cr_commission_can_adjust() TO authenticated, service_role;

-- Corrige a base de um lançamento em mês aberto (ou volta ao valor do RykaPay com _base_cents NULL), sempre com motivo.
CREATE OR REPLACE FUNCTION public.cr_commission_adjust_entry(_entry_id uuid, _base_cents bigint, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e public.cr_commission_entries%ROWTYPE;
  me uuid := public.get_current_user_id();
  me_name text;
  reason_value text := btrim(COALESCE(_reason, ''));
  period_status text;
  original bigint;
  has_override boolean;
  target bigint;
  new_commission bigint;
BEGIN
  IF me IS NULL OR NOT public.cr_commission_can_adjust() THEN
    RAISE EXCEPTION 'Só administradores corrigem o valor de um lançamento.' USING ERRCODE = '42501';
  END IF;
  IF length(reason_value) < 5 THEN RAISE EXCEPTION 'Informe o motivo da correção.'; END IF;
  IF length(reason_value) > 500 THEN RAISE EXCEPTION 'O motivo pode ter até 500 caracteres.'; END IF;

  SELECT * INTO e FROM public.cr_commission_entries
   WHERE id = _entry_id AND account_id = public.get_current_user_account_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF e.kind = 'estorno' THEN RAISE EXCEPTION 'Estornos não podem ser corrigidos.'; END IF;

  SELECT p.status INTO period_status FROM public.cr_commission_periods p
   WHERE p.account_id = e.account_id AND p.recipient_key = e.recipient_key AND p.month = e.competence_month FOR UPDATE;
  IF period_status IS DISTINCT FROM 'em_apuracao' THEN
    RAISE EXCEPTION 'Este mês já foi fechado ou está arquivado: o lançamento não pode mais ser alterado.';
  END IF;

  SELECT a.original_base_cents INTO original FROM public.cr_commission_entry_adjustments a
   WHERE a.account_id = e.account_id AND a.charge_key = e.charge_key ORDER BY a.created_at, a.id LIMIT 1;
  SELECT a.new_base_cents IS NOT NULL INTO has_override FROM public.cr_commission_entry_adjustments a
   WHERE a.account_id = e.account_id AND a.charge_key = e.charge_key ORDER BY a.created_at DESC, a.id DESC LIMIT 1;
  IF NOT COALESCE(has_override, false) THEN original := e.base_cents; END IF;

  IF _base_cents IS NULL THEN
    IF NOT COALESCE(has_override, false) THEN RAISE EXCEPTION 'Este lançamento já está com o valor do RykaPay.'; END IF;
    target := original;
  ELSE
    IF _base_cents < 0 OR _base_cents > 100000000 THEN RAISE EXCEPTION 'Valor inválido.'; END IF;
    IF _base_cents = e.base_cents THEN RAISE EXCEPTION 'O valor informado é igual ao atual.'; END IF;
    target := _base_cents;
  END IF;
  new_commission := round(target * e.rate_percent / 100);

  SELECT u.name INTO me_name FROM public.users u WHERE u.id = me;
  INSERT INTO public.cr_commission_entry_adjustments
    (account_id, charge_key, deal_id, clinic_name, recipient_name, competence_month, original_base_cents, previous_base_cents, new_base_cents, reason, created_by, created_by_name)
  VALUES (e.account_id, e.charge_key, e.deal_id, e.clinic_name, e.recipient_name, e.competence_month, original, e.base_cents, _base_cents, reason_value, me, COALESCE(NULLIF(btrim(me_name), ''), 'Administrador'));

  UPDATE public.cr_commission_entries SET base_cents = target, commission_cents = new_commission, updated_at = now() WHERE id = e.id;
  UPDATE public.cr_commission_periods p
     SET base_cents = p.base_cents + (target - e.base_cents), commission_cents = p.commission_cents + (new_commission - e.commission_cents), updated_at = now()
   WHERE p.account_id = e.account_id AND p.recipient_key = e.recipient_key AND p.month = e.competence_month;

  RETURN jsonb_build_object('base_cents', target, 'commission_cents', new_commission);
END $$;
REVOKE EXECUTE ON FUNCTION public.cr_commission_adjust_entry(uuid, bigint, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cr_commission_adjust_entry(uuid, bigint, text) TO authenticated, service_role;