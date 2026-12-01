CREATE TABLE public.client_monthly_goal_overrides (
 client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
 month text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 goal_amount numeric NOT NULL CHECK (goal_amount > 0),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (client_id, month)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_monthly_goal_overrides TO authenticated;
GRANT ALL ON public.client_monthly_goal_overrides TO service_role;
ALTER TABLE public.client_monthly_goal_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY goal_override_read ON public.client_monthly_goal_overrides FOR SELECT TO authenticated USING (account_id IN (SELECT account_id FROM public.users WHERE auth_user_id = (select auth.uid())) AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = client_id AND c.account_id = client_monthly_goal_overrides.account_id));
CREATE POLICY goal_override_insert ON public.client_monthly_goal_overrides FOR INSERT TO authenticated WITH CHECK (updated_by = (select auth.uid()) AND account_id IN (SELECT account_id FROM public.users WHERE auth_user_id = (select auth.uid())) AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = client_id AND c.account_id = client_monthly_goal_overrides.account_id));
CREATE POLICY goal_override_update ON public.client_monthly_goal_overrides FOR UPDATE TO authenticated USING (account_id IN (SELECT account_id FROM public.users WHERE auth_user_id = (select auth.uid())) AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = client_id AND c.account_id = client_monthly_goal_overrides.account_id)) WITH CHECK (updated_by = (select auth.uid()) AND account_id IN (SELECT account_id FROM public.users WHERE auth_user_id = (select auth.uid())) AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = client_id AND c.account_id = client_monthly_goal_overrides.account_id));
CREATE POLICY goal_override_delete ON public.client_monthly_goal_overrides FOR DELETE TO authenticated USING (account_id IN (SELECT account_id FROM public.users WHERE auth_user_id = (select auth.uid())) AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = client_id AND c.account_id = client_monthly_goal_overrides.account_id));
CREATE INDEX client_monthly_goal_overrides_account_month_idx ON public.client_monthly_goal_overrides(account_id, month);
COMMENT ON TABLE public.client_monthly_goal_overrides IS 'ROY-only monthly consolidated goal adjustments; integration source data remains unchanged.';