// Sync de clientes do Clínica Ryka → preenche client_ryka_provisions com matches
// Espera que o projeto Ryka exponha um endpoint GET protegido por JWT do projeto + x-api-key:
//
//   GET <CLINICA_RYKA_LIST_URL>
//   Header: Authorization: Bearer <CLINICA_RYKA_AUTH_JWT ou anon key pública Ryka>
//   Header: apikey: <CLINICA_RYKA_AUTH_JWT ou anon key pública Ryka>
//   Header: x-api-key: <CLINICA_RYKA_API_KEY>
//   Resposta: { clients: [{ id, name, email, phone, is_active?, created_at? }, ...] }

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { canonicalEmail } from "../_shared/email-normalize.ts";
import { phoneCoreKey } from "../_shared/phone-normalize.ts";
import { addToIndex, pickBestClinic, rykaClinicId, type RykaClinic } from "./match.ts";
import { hasRecentActivity } from "./activity.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const RYKA_PUBLIC_ANON_JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhjcWF6cGRxdmRraXJieHV5bXB4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4NDQ4MTEsImV4cCI6MjA4NTQyMDgxMX0.tiMIUsvR93Rr8M5UdZQjPjZEfYzgFhPrlXHA-D7KM5o";

function rykaHeaders(apiKey: string, authJwt: string) {
  // O gateway do projeto Ryka exige um JWT válido no Authorization; a função
  // exposta valida a integração com x-api-key separadamente.
  const clean = apiKey.replace(/^Bearer\s+/i, "").trim();
  const cleanJwt = authJwt.replace(/^Bearer\s+/i, "").trim();
  return {
    Accept: "application/json",
    Authorization: `Bearer ${cleanJwt}`,
    apikey: cleanJwt,
    "x-api-key": clean,
  };
}

function listClientsUrl(url: string) {
  const u = new URL(url);
  if (!u.searchParams.has("action")) u.searchParams.set("action", "list_clients");
  return u.toString();
}

async function fetchRykaWithRedirects(url: string, headers: Record<string, string>) {
  let currentUrl = url;
  for (let i = 0; i < 5; i += 1) {
    const response = await fetch(currentUrl, {
      method: "GET",
      headers,
      redirect: "manual",
    });

    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return response;
    }

    const location = response.headers.get("location");
    response.body?.cancel();
    if (!location) return response;
    currentUrl = new URL(location, currentUrl).toString();
  }

  throw new Error("Ryka redirecionou muitas vezes");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResp({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
  const LIST_URL = Deno.env.get("CLINICA_RYKA_LIST_URL");
  const API_KEY = Deno.env.get("CLINICA_RYKA_API_KEY");
  const RYKA_AUTH_JWT = Deno.env.get("CLINICA_RYKA_AUTH_JWT") || RYKA_PUBLIC_ANON_JWT;

  if (!LIST_URL || !API_KEY) {
    return jsonResp({ error: "Integração Ryka não configurada (CLINICA_RYKA_LIST_URL/API_KEY)" }, 500);
  }

  // Auth: aceita (a) chamada por usuário logado ou (b) cron com x-cron-secret
  const CRON_SECRET = Deno.env.get("RYKA_CRON_TOKEN") || Deno.env.get("RYKA_CRON_SECRET");
  const cronHeader = req.headers.get("x-cron-secret");
  const isCron = !!(CRON_SECRET && cronHeader && cronHeader === CRON_SECRET);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  // { "dry_run": true } calcula os vínculos e devolve as trocas sem gravar nada.
  let dryRun = false;
  try { const body = await req.json(); dryRun = body?.dry_run === true; } catch { /* sem corpo */ }

  let accountIds: string[] = [];
  let triggeredBy: string | null = null;

  if (isCron) {
    const { data: accs } = await admin.from("accounts").select("id");
    accountIds = (accs || []).map((a: any) => a.id);
  } else {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return jsonResp({ error: "Não autorizado" }, 401);
    const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claims, error: authErr } = await callerClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (authErr || !claims?.claims) return jsonResp({ error: "Token inválido" }, 401);
    const authUserId = claims.claims.sub as string;
    const { data: userRow } = await admin
      .from("users")
      .select("id, account_id")
      .eq("auth_user_id", authUserId)
      .maybeSingle();
    if (!userRow?.account_id) return jsonResp({ error: "Usuário sem conta vinculada" }, 403);
    accountIds = [userRow.account_id];
    triggeredBy = userRow.id;
  }

  if (accountIds.length === 0) return jsonResp({ error: "Nenhuma conta para sincronizar" }, 400);

  // 0) Uso das clínicas (ação opcional na Ryka; ausente = segue sem métricas de uso)
  const usageByClinic = new Map<string, any>();
  let usageStatus = "indisponivel";
  try {
    const uu = new URL(LIST_URL!); uu.searchParams.set("action", "clinic_usage");
    const ur = await fetchRykaWithRedirects(uu.toString(), rykaHeaders(API_KEY, RYKA_AUTH_JWT));
    const ut = await ur.text();
    if (ur.ok) {
      const up = JSON.parse(ut);
      const arr = Array.isArray(up?.usage) ? up.usage : Array.isArray(up?.clinics) ? up.clinics : [];
      for (const u of arr) if (u?.clinic_id) usageByClinic.set(String(u.clinic_id), u);
      usageStatus = arr.length ? "ok" : "vazio";
    } else { console.warn("[sync-ryka-clinics] clinic_usage", ur.status, ut.slice(0, 200)); }
  } catch (e: any) { console.warn("[sync-ryka-clinics] clinic_usage falhou", e?.message || e); }
  const usageRows: any[] = [];

  // 1) Buscar lista de clínicas no Ryka (uma vez)
  let rykaList: any[] = [];
  try {
    const rykaUrl = listClientsUrl(LIST_URL);
    const r = await fetchRykaWithRedirects(rykaUrl, rykaHeaders(API_KEY, RYKA_AUTH_JWT));
    const txt = await r.text();
    if (!r.ok) {
      console.error("[sync-ryka-clinics] Ryka request failed", { status: r.status, url: rykaUrl, body: txt.slice(0, 300) });
      return jsonResp({ error: `Ryka ${r.status}: ${txt.slice(0, 300)}` }, 502);
    }
    let parsed: any = null;
    try { parsed = JSON.parse(txt); } catch { return jsonResp({ error: "Resposta Ryka não é JSON", raw: txt.slice(0, 300) }, 502); }
    rykaList = Array.isArray(parsed?.clients) ? parsed.clients : Array.isArray(parsed?.clinics) ? parsed.clinics : Array.isArray(parsed) ? parsed : [];
  } catch (e: any) {
    return jsonResp({ error: `Falha ao chamar Ryka: ${e?.message || e}` }, 502);
  }

  // 2) Indexar por email / telefone
  // Uma chave pode ter mais de um cadastro (antigo desativado + o real): guardamos
  // todos e a escolha fica com pickBestClinic (ativa e com acesso mais recente).
  const byEmail = new Map<string, RykaClinic[]>();
  const byPhone = new Map<string, RykaClinic[]>();
  const byDoc = new Map<string, RykaClinic[]>();
  const lastLoginOf = (c: RykaClinic) => {
    const id = rykaClinicId(c);
    return (id ? usageByClinic.get(id)?.last_login_at : null) ?? c?.last_login_at ?? null;
  };
  const docKey = (v: any) => { const d = String(v || "").replace(/\D/g, ""); return d.length >= 11 ? d : null; };
  for (const c of rykaList) {
    addToIndex(byDoc, docKey(c?.cnpj), c);
    addToIndex(byEmail, canonicalEmail(c?.email), c);
    addToIndex(byPhone, phoneCoreKey(c?.phone), c);
  }

  const ELIGIBLE = ["mentoring", "club", "conselho de anjo", "ryka", "mvp", "private"];
  const totals = { matched: 0, inserted: 0, updated: 0, unmatched: 0 };
  // Clientes cujo vínculo mudou de clínica nesta rodada (auditoria no retorno e no log).
  const relinked: Record<string, unknown>[] = [];

  for (const accountId of accountIds) {
    // 3) Clientes elegíveis da conta
    // Lido em páginas: a leitura simples devolve no máximo 1000 linhas e deixava
    // de fora parte da carteira.
    const clients: any[] = [];
    let clErr: { message: string } | null = null;
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await admin
        .from("clients")
        .select("id, account_id, full_name, emails, phone_e164, cpf, cnpj, client_products(products(name))")
        .eq("account_id", accountId)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) { clErr = error; break; }
      clients.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    if (clErr) { console.error("[sync-ryka-clinics] clients err", accountId, clErr.message); continue; }

    const eligible = (clients || []).filter((c: any) =>
      (c.client_products || []).some((cp: any) => { const n = String(cp?.products?.name || "").toLowerCase(); return ELIGIBLE.some((e) => n.includes(e)); })
    );
    if (eligible.length === 0) continue;

    // 4) Provisões já existentes
    const clientIds = eligible.map((c: any) => c.id);
    const existingByClient = new Map<string, any>();
    if (clientIds.length) {
      for (let i = 0; i < clientIds.length; i += 100) {
        const { data: provs, error: pErr } = await admin
          .from("client_ryka_provisions")
          .select("id, client_id, status, ryka_response, created_at")
          .in("client_id", clientIds.slice(i, i + 100))
          .order("created_at", { ascending: false });
        if (pErr) throw new Error(`provisões: ${pErr.message}`);
        for (const p of provs || []) {
          if (!existingByClient.has(p.client_id)) existingByClient.set(p.client_id, p);
        }
      }
    }

    // 5) Match + upsert
    const toInsert: any[] = [];
    const toUpdate: { id: string; payload: any }[] = [];

    for (const c of eligible) {
      const emails = Array.isArray(c.emails)
        ? c.emails.map((e: any) => (typeof e === "string" ? e : e?.email)).filter(Boolean)
        : (c.emails ? [c.emails] : []);
      let rykaMatch: any = null;
      let matchedBy: string | null = null;
      // Junta os cadastros achados por qualquer chave e escolhe um só.
      const found = new Map<string, { clinic: RykaClinic; via: string; strength: number }>();
      const collect = (cands: RykaClinic[] | undefined, via: string, strength: number) => {
        for (const cl of cands || []) {
          const id = rykaClinicId(cl);
          if (id && !found.has(id)) found.set(id, { clinic: cl, via, strength });
        }
      };
      for (const e of emails) { const ce = canonicalEmail(e); if (ce) collect(byEmail.get(ce), "email", 3); }
      { const k = phoneCoreKey(c.phone_e164); if (k) collect(byPhone.get(k), "phone", 2); }
      for (const d of [c.cnpj, c.cpf]) { const k = docKey(d); if (k) collect(byDoc.get(k), "document", 1); }
      const currentClinicId = existingByClient.get(c.id)?.ryka_response?.clinic_id ?? null;
      rykaMatch = pickBestClinic([...found.values()].map((f) => f.clinic), {
        lastLoginOf,
        strengthOf: (cl) => found.get(rykaClinicId(cl)!)?.strength ?? 0,
        currentClinicId,
        activityOf: (cl) => {
          const u = usageByClinic.get(rykaClinicId(cl)!);
          return (Number(u?.active_users_30d) || 0) * 1000 + (Number(u?.leads_30d) || 0) + (Number(u?.appointments_30d) || 0);
        },
        clientDocs: [c.cnpj, c.cpf],
      });
      if (rykaMatch) matchedBy = found.get(rykaClinicId(rykaMatch)!)?.via ?? null;
      if (!rykaMatch) { totals.unmatched += 1; continue; }

      const matchedClinicId = rykaMatch.clinic_id ?? rykaMatch.id ?? null;
      if (currentClinicId && matchedClinicId && String(currentClinicId) !== String(matchedClinicId)) {
        relinked.push({ client_id: c.id, client: c.full_name, from: String(currentClinicId), to: String(matchedClinicId), to_name: rykaMatch.name ?? null, matched_by: matchedBy });
      }
      const rykaStatus = rykaMatch.status ?? (typeof rykaMatch.is_active === "boolean" ? (rykaMatch.is_active ? "active" : "inactive") : null);

      totals.matched += 1;
      const responseEmail = rykaMatch.email || (emails[0] ?? null);
      const responsePhone = rykaMatch.phone || c.phone_e164 || null;

      const payload = {
        account_id: c.account_id,
        client_id: c.id,
        email: responseEmail,
        phone: responsePhone,
        status: "success",
        error: null,
        whatsapp_status: null,
        whatsapp_error: null,
        ryka_response: {
          source: "sync-ryka-clinics",
          matched_by: matchedBy,
          clinic_id: matchedClinicId,
          ryka_status: rykaStatus,
          last_login_at: rykaMatch.last_login_at ?? null,
          created_at: rykaMatch.created_at ?? null,
          synced_at: new Date().toISOString(),
        },
        triggered_by: triggeredBy,
      };

      const usage = matchedClinicId ? usageByClinic.get(String(matchedClinicId)) : null;
      if (usage) {
        const n = (v: any) => (typeof v === "number" ? v : v == null ? null : Number(v) || 0);
        usageRows.push({
          account_id: c.account_id, client_id: c.id, clinic_id: String(matchedClinicId),
          last_login_at: usage.last_login_at ?? rykaMatch.last_login_at ?? null,
          active_users_7d: n(usage.active_users_7d), active_users_30d: n(usage.active_users_30d), users_total: n(usage.users_total),
          leads_7d: n(usage.leads_7d), leads_30d: n(usage.leads_30d), appointments_30d: n(usage.appointments_30d), consultations_30d: n(usage.consultations_30d),
          has_action_plan: usage.has_action_plan ?? null, action_plan_updated_at: usage.action_plan_updated_at ?? null,
          modules_used: Array.isArray(usage.modules_used) ? usage.modules_used.map(String) : null, raw: usage,
        });
        if (usage.last_login_at) payload.ryka_response.last_login_at = usage.last_login_at;
        // Sessão que nunca expira não gera novo login no Clínica Ryka: agenda ou leads dos últimos 30 dias contam como uso.
        (payload.ryka_response as Record<string, unknown>).active_at = hasRecentActivity(usage) ? payload.ryka_response.synced_at : null;
      }
      const existing = existingByClient.get(c.id);
      if (existing && existing.status === "success") {
        toUpdate.push({ id: existing.id, payload: { ryka_response: payload.ryka_response, email: payload.email, phone: payload.phone } });
      } else {
        toInsert.push(payload);
      }
    }

    if (dryRun) { totals.inserted += toInsert.length; totals.updated += toUpdate.length; continue; }
    if (toInsert.length) {
      const { error: insErr } = await admin.from("client_ryka_provisions").insert(toInsert);
      if (insErr) { console.error("[sync-ryka-clinics] insert err", accountId, insErr.message); continue; }
      totals.inserted += toInsert.length;
    }
    for (const u of toUpdate) {
      await admin.from("client_ryka_provisions").update(u.payload).eq("id", u.id);
      totals.updated += 1;
    }
  }

  if (relinked.length) console.log("[sync-ryka-clinics] vínculos trocados", JSON.stringify(relinked));
  if (usageRows.length && !dryRun) {
    const { error: uErr } = await admin.from("client_ryka_usage_daily").upsert(usageRows, { onConflict: "client_id,snapshot_date" });
    if (uErr) console.error("[sync-ryka-clinics] usage upsert", uErr.message);
  }

  return jsonResp({
    usage_status: usageStatus,
    usage_saved: usageRows.length,
    success: true,
    dry_run: dryRun,
    relinked,
    mode: isCron ? "cron" : "user",
    ryka_total: rykaList.length,
    accounts_processed: accountIds.length,
    matched_count: totals.matched,
    inserted: totals.inserted,
    updated: totals.updated,
    unmatched_count: totals.unmatched,
  });
});
