import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { buildCommission, type CommissionAssignment, type CommissionEntry } from "../_shared/crCommission.ts";
import { payDay, type PayPortfolio } from "../_shared/rykaPayPortfolio.ts";

// Same fixed account as rykapay-portfolio: the stored portfolio read belongs to it.
const ROY_ACCOUNT = "796e7970-fd93-4574-a871-6090624cace6";
// Deal custom field "Forma da Pagamento".
const PAYMENT_FIELD = "b2cd2366-b990-43d9-a0b7-1b567fbed729";
const FROZEN = ["aprovada", "paga", "conciliada"];
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const chunks = <T>(list: T[], size = 80) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Método não permitido." }, 405);
  const auth = req.headers.get("Authorization");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!auth?.startsWith("Bearer ") || !url || !anon || !serviceKey) return reply({ error: "Entre no ROY para apurar." }, 401);
  const db = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: claims, error: authError } = await db.auth.getClaims(auth.slice(7));
  const uid = claims?.claims?.sub;
  if (authError || !uid) return reply({ error: "Sessão inválida." }, 401);
  const { data: me } = await db.from("users").select("account_id,is_active").eq("auth_user_id", uid).maybeSingle();
  if (!me || me.is_active === false || me.account_id !== ROY_ACCOUNT) return reply({ error: "Apuração indisponível para esta conta." }, 403);
  // Only management recomputes: the apuração covers every seller.
  const { data: manager } = await db.rpc("can_manage_spiff_payments", { _auth_user_id: uid });
  if (manager !== true) return reply({ error: "Só a gestão atualiza a apuração de comissões." }, 403);

  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const must = <T>(res: { data: T | null; error: unknown }): T => { if (res.error || res.data === null) throw new Error("read_failed"); return res.data; };
    const { data: snapshot, error: snapshotError } = await admin.from("pay_portfolio_snapshots").select("data").eq("account_id", ROY_ACCOUNT).eq("scope_key", "all").maybeSingle();
    if (snapshotError) throw new Error("read_failed");
    const portfolio = snapshot?.data as PayPortfolio | undefined;
    if (!portfolio || !Array.isArray(portfolio.clinics)) return reply({ skipped: "no_portfolio" });
    // An incomplete RykaPay read must never look like refunds or lost commission.
    if (portfolio.partial) return reply({ skipped: "partial" });

    const dealIds = portfolio.clinics.map(c => c.dealId);
    const [links, sellers, periods, adjustments] = await Promise.all([
      admin.from("cr_commission_assignments").select("deal_id,external_seller_id,payment_method").eq("account_id", ROY_ACCOUNT).limit(5000).then(must),
      admin.from("cr_commission_sellers").select("id,name").eq("account_id", ROY_ACCOUNT).limit(1000).then(must),
      admin.from("cr_commission_periods").select("recipient_key,month,status").eq("account_id", ROY_ACCOUNT).in("status", FROZEN).limit(5000).then(must),
      admin.from("cr_commission_entry_adjustments").select("charge_key,new_base_cents").eq("account_id", ROY_ACCOUNT).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(5000).then(must),
    ]);
    // The latest correction of each charge wins; a null value means "back to the RykaPay amount".
    const baseOverrides: Record<string, number | undefined> = {};
    for (const a of adjustments) baseOverrides[a.charge_key as string] = a.new_base_cents === null ? undefined : Number(a.new_base_cents);
    const dealMethods: Record<string, string | null> = {};
    for (const part of chunks(dealIds)) {
      const rows = must(await admin.from("deal_field_values").select("deal_id,value_text").eq("field_id", PAYMENT_FIELD).eq("account_id", ROY_ACCOUNT).in("deal_id", part));
      for (const r of rows) dealMethods[r.deal_id as string] = r.value_text as string | null;
    }
    const sellerName = new Map(sellers.map(s => [s.id as string, s.name as string]));
    const assignments: Record<string, CommissionAssignment> = {};
    for (const l of links) {
      const name = l.external_seller_id ? sellerName.get(l.external_seller_id as string) : undefined;
      assignments[l.deal_id as string] = {
        recipient: name ? { id: l.external_seller_id as string, name } : null,
        method: l.payment_method as string | null,
      };
    }
    const frozenPeriods = periods.map(p => `${p.recipient_key}|${p.month}`);
    const frozenEntries: CommissionEntry[] = [];
    for (const month of [...new Set(periods.map(p => p.month as string))]) {
      const rows = must(await admin.from("cr_commission_entries").select("*").eq("account_id", ROY_ACCOUNT).eq("competence_month", month).limit(5000));
      for (const r of rows) {
        if (!frozenPeriods.includes(`${r.recipient_key}|${r.competence_month}`)) continue;
        frozenEntries.push({
          chargeKey: r.charge_key, recipientKey: r.recipient_key, recipientName: r.recipient_name, isExternal: r.is_external,
          competenceMonth: r.competence_month, paidOn: r.paid_on, dealId: r.deal_id, clinicName: r.clinic_name, contractKind: r.contract_kind,
          paymentMethod: r.payment_method, methodSource: r.method_source, kind: r.kind,
          baseCents: Number(r.base_cents), ratePercent: Number(r.rate_percent), commissionCents: Number(r.commission_cents),
        });
      }
    }

    const today = payDay(new Date().toISOString()) as string;
    const result = buildCommission({ portfolio, today, assignments, dealMethods, frozenPeriods, frozenEntries, baseOverrides });
    const { data: applied, error: applyError } = await admin.rpc("cr_commission_apply", {
      _account_id: ROY_ACCOUNT,
      _periods: result.periods.map(p => ({
        recipient_key: p.recipientKey, recipient_name: p.recipientName, is_external: p.isExternal, month: p.month,
        active_clinics: p.activeClinics, rate_percent: p.ratePercent, base_cents: p.baseCents, commission_cents: p.commissionCents, status: p.status,
      })),
      _entries: result.entries.map(e => ({
        charge_key: e.chargeKey, recipient_key: e.recipientKey, recipient_name: e.recipientName, is_external: e.isExternal,
        competence_month: e.competenceMonth, paid_on: e.paidOn, deal_id: e.dealId, clinic_name: e.clinicName, contract_kind: e.contractKind,
        payment_method: e.paymentMethod, method_source: e.methodSource, kind: e.kind,
        base_cents: e.baseCents, rate_percent: e.ratePercent, commission_cents: e.commissionCents,
      })),
    });
    if (applyError) throw new Error("apply_failed");
    return reply({ ok: true, generatedAt: portfolio.generatedAt, periods: result.periods.length, ...(applied as Record<string, unknown>) });
  } catch {
    return reply({ error: "Não foi possível atualizar a apuração de comissões. Tente novamente." }, 502);
  }
});
