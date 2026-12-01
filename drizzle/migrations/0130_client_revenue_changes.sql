CREATE TABLE public.client_revenue_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  client_id uuid NOT NULL,
  month text NOT NULL,
  old_revenue numeric,
  new_revenue numeric,
  changed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_revenue_changes_client_idx ON public.client_revenue_changes (client_id, created_at DESC);
CREATE INDEX client_revenue_changes_account_idx ON public.client_revenue_changes (account_id);
CREATE INDEX client_revenue_changes_changed_by_idx ON public.client_revenue_changes (changed_by);

GRANT SELECT ON public.client_revenue_changes TO authenticated;
GRANT ALL ON public.client_revenue_changes TO service_role;

ALTER TABLE public.client_revenue_changes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view revenue changes in their account"
ON public.client_revenue_changes FOR SELECT TO authenticated
USING (account_id IN (SELECT users.account_id FROM public.users WHERE users.auth_user_id = (SELECT auth.uid())));

CREATE OR REPLACE FUNCTION public.log_client_revenue_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account uuid;
  v_client uuid;
  v_month text;
  v_old numeric;
  v_new numeric;
  v_actor uuid;
BEGIN
  BEGIN
    IF TG_OP = 'DELETE' THEN
      v_account := OLD.account_id; v_client := OLD.client_id; v_month := left(OLD.month, 7); v_old := OLD.revenue; v_new := NULL;
    ELSE
      v_account := NEW.account_id; v_client := NEW.client_id; v_month := left(NEW.month, 7); v_new := NEW.revenue;
      IF TG_OP = 'UPDATE' THEN
        v_old := OLD.revenue;
        IF v_old IS NOT DISTINCT FROM v_new THEN RETURN NULL; END IF;
      ELSIF NEW.notes = 'Faturamento inicial (entrada na mentoria)' THEN
        RETURN NULL;
      END IF;
    END IF;

    -- Cliente sendo excluído: nada a registrar.
    IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = v_client) THEN RETURN NULL; END IF;

    SELECT u.id INTO v_actor FROM public.users u
    WHERE u.auth_user_id = auth.uid() AND u.account_id = v_account LIMIT 1;
    IF v_actor IS NULL AND TG_OP <> 'DELETE' THEN
      SELECT u.id INTO v_actor FROM public.users u WHERE u.id = NEW.created_by;
    END IF;

    INSERT INTO public.client_revenue_changes (account_id, client_id, month, old_revenue, new_revenue, changed_by)
    VALUES (v_account, v_client, v_month, v_old, v_new, v_actor);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'log_client_revenue_change: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_client_revenue_change() FROM public, anon, authenticated;

CREATE TRIGGER trg_log_client_revenue_change
AFTER INSERT OR UPDATE OF revenue OR DELETE ON public.client_revenue_history
FOR EACH ROW EXECUTE FUNCTION public.log_client_revenue_change();