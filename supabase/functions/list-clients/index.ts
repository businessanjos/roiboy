import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  authenticateRequest,
  unauthorizedResponse,
  logApiKeyUsage,
} from "../_shared/api-key-auth.ts";
import { pickCurrentRevenue, saoPauloMonth } from "./currentRevenue.ts";
import {
  CLOSED_TAB_STATUSES,
  ONGOING_CONTRACT_STATUSES,
  isClosedTabFilter,
  pickClosedTabClientIds,
} from "./closedContractsTab.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-account-id, x-session-token",
};

const RYKA_USAGE_LEVELS = ["em_uso", "atencao", "parada", "sem_uso"];
const rykaHasAccess = (status: unknown) => status === "success" || status === "active";
const rykaLastLogin = (response: unknown): string | null => {
  const value = response && typeof response === "object" ? (response as Record<string, unknown>).last_login_at : null;
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
};
const rykaActiveAt = (response: unknown): string | null => {
  const value = response && typeof response === "object" ? (response as Record<string, unknown>).active_at : null;
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
};
/** Último sinal de uso: o mais recente entre o login registrado e a movimentação (agenda/leads) lida do Clínica Ryka. */
const rykaLastUse = (response: unknown): string | null => {
  const login = rykaLastLogin(response), active = rykaActiveAt(response);
  if (!login || !active) return login ?? active;
  return Date.parse(active) > Date.parse(login) ? active : login;
};
/** Mesma regra de src/lib/ryka/clinicUsage.ts: até 14 dias em uso, 15 a 30 atenção, mais de 30 parada, nunca entrou sem uso. */
function rykaUsageLevel(lastLoginAt: string | null, now = Date.now()) {
  if (!lastLoginAt) return "sem_uso";
  const days = Math.max(0, Math.floor((now - Date.parse(lastLoginAt)) / 86_400_000));
  return days > 30 ? "parada" : days >= 15 ? "atencao" : "em_uso";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Try new auth first (Authorization header with JWT or API Key)
    let auth = await authenticateRequest(req, supabase);
    let userRole = "admin"; // Default for API key users

    // Fallback to legacy x-session-token auth for backward compatibility
    if (!auth.authenticated) {
      const accountId = req.headers.get("x-account-id");
      const sessionToken = req.headers.get("x-session-token");

      if (accountId && sessionToken) {
        const { data: user, error: userError } = await supabase
          .from("users")
          .select("id, account_id, role")
          .eq("account_id", accountId)
          .eq("id", sessionToken)
          .single();

        if (!userError && user) {
          auth = {
            authenticated: true,
            userId: user.id,
            accountId: user.account_id,
            method: "jwt",
          };
          userRole = user.role || "viewer";
        }
      }
    }

    if (!auth.authenticated) {
      console.error("Authentication failed:", auth.error);
      return unauthorizedResponse(corsHeaders, auth.error);
    }

    const accountId = auth.accountId!;
    const userId = auth.userId;

    // Cadastros com telefone da própria equipe não são clientes (mesma regra das
    // métricas e do RoyZapp). Os registrados como internos somem da lista; os que
    // só batem com telefone de colaborador continuam na lista, marcados
    // "Interno", e nenhum dos dois entra no total de clientes.
    const { data: internalSplitData } = await supabase.rpc(
      "internal_client_split",
      { p_account_id: accountId },
    );
    const internalSplit = (internalSplitData ?? {}) as {
      all?: unknown;
      hidden?: unknown;
    };
    const internalAllIds: string[] = Array.isArray(internalSplit.all)
      ? internalSplit.all.map((id) => String(id))
      : [];
    const internalHiddenIds: string[] = Array.isArray(internalSplit.hidden)
      ? internalSplit.hidden.map((id) => String(id))
      : [];
    const internalMarkedIds: string[] = internalAllIds.filter(
      (id) => !internalHiddenIds.includes(id),
    );
    const internalMarkedSet = new Set(internalMarkedIds);

    // For API key auth, default to admin role
    // For JWT/session auth, fetch user role
    if (auth.method !== "api_key" && userId) {
      const { data: userRole2 } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .single();
      userRole = userRole2?.role || "viewer";
    }

    // Parse query params for pagination and search
    const url = new URL(req.url);
    const search = url.searchParams.get("search") || "";
    const limit = Math.min(
      parseInt(url.searchParams.get("limit") || "50"),
      200
    );
    const offset = parseInt(url.searchParams.get("offset") || "0");
    const statusFilter = url.searchParams.get("status") || "";

    // Server-side filter parameters
    const responsibleUserId = url.searchParams.get("responsible_user_id") || "";
    const productId = url.searchParams.get("product_id") || "";
    const vnpsClass = url.searchParams.get("vnps_class") || "";
    const contractFilter = url.searchParams.get("contract_filter") || "";
    const clientStatus = url.searchParams.get("client_status") || "";
    const withLinks = url.searchParams.get("with_links") === "true";
    const countryCode = (url.searchParams.get("country") || "").toUpperCase();
    const educationFilter = url.searchParams.get("education") || "";
    const areaFilter = url.searchParams.get("area") || "";
    const specialtyFilter = url.searchParams.get("specialty") || "";
    const sortParam = url.searchParams.get("sort") || "recent";
    // "initial" | "current" | "any" — isola clientes sem faturamento preenchido
    // (nulo ou zero) para mutirão de preenchimento no CS.
    const revenueMissing = url.searchParams.get("revenue_missing") || "";
    const rykaUsageParam = url.searchParams.get("ryka_usage") || "";
    const rykaUsage = RYKA_USAGE_LEVELS.includes(rykaUsageParam) ? rykaUsageParam : "";
    // Filtro de período sobre a última atualização do cliente (recent_activity_at)
    const isoOrEmpty = (v: string | null) => {
      if (!v) return "";
      const d = new Date(v);
      return isNaN(d.getTime()) ? "" : d.toISOString();
    };
    const updatedFrom = isoOrEmpty(url.searchParams.get("updated_from"));
    const updatedTo = isoOrEmpty(url.searchParams.get("updated_to"));


    // Native (DB-orderable) sort mapping.
    const NATIVE_SORTS: Record<string, { col: string; asc: boolean }> = {
      recent: { col: "recent_activity_at", asc: false },
      alphabetical: { col: "full_name", asc: true },
      initial_asc: { col: "initial_revenue", asc: true },
      initial_desc: { col: "initial_revenue", asc: false },
    };
    // "Fat. Atual" junta equipe + Clínica Ryka, então a ordem é feita em memória.
    const MEMORY_SORTS = new Set([
      "current_asc",
      "current_desc",
      "evolution_asc",
      "evolution_desc",
      "record_asc",
      "record_desc",
    ]);
    const isMemorySort = MEMORY_SORTS.has(sortParam);
    const nativeSort = NATIVE_SORTS[sortParam] || NATIVE_SORTS.recent;

    // Map ISO country code -> list of DDI prefixes (digits only).
    // Multiple codes can share a DDI (US/CA on +1) and one country can have multiple (rare).
    const COUNTRY_DDI: Record<string, string[]> = {
      BR: ["55"], US: ["1"], CA: ["1"], PT: ["351"], ES: ["34"], FR: ["33"],
      GB: ["44"], DE: ["49"], IT: ["39"], NL: ["31"], CH: ["41"], BE: ["32"],
      AT: ["43"], DK: ["45"], SE: ["46"], NO: ["47"], FI: ["358"], IE: ["353"],
      PL: ["48"], CZ: ["420"], GR: ["30"], RO: ["40"], HU: ["36"], RU: ["7"],
      UA: ["380"], TR: ["90"], IL: ["972"], AE: ["971"], SA: ["966"], QA: ["974"],
      ZA: ["27"], EG: ["20"], MX: ["52"], AR: ["54"], CL: ["56"], CO: ["57"],
      VE: ["58"], PE: ["51"], UY: ["598"], PY: ["595"], BO: ["591"], EC: ["593"],
      CR: ["506"], PA: ["507"], CU: ["53"], DO: ["1"], GT: ["502"], HN: ["504"],
      SV: ["503"], NI: ["505"], BZ: ["501"], HT: ["509"], JP: ["81"], KR: ["82"],
      CN: ["86"], TW: ["886"], HK: ["852"], SG: ["65"], MY: ["60"], ID: ["62"],
      PH: ["63"], TH: ["66"], VN: ["84"], IN: ["91"], PK: ["92"], BD: ["880"],
      LK: ["94"], NP: ["977"], NZ: ["64"], AU: ["61"], MD: ["373"],
    };

    console.log(
      `Listing clients for account ${accountId}, auth_method: ${auth.method}, search: "${search}", limit: ${limit}, offset: ${offset}, contractFilter: "${contractFilter}"`
    );

    const emptyResponse = (teamUsers: any[] = []) =>
      new Response(
        JSON.stringify({ clients: [], total: 0, limit, offset, team_users: teamUsers }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );

    // Pre-filter by VNPS class if needed (must happen before main query pagination)
    let vnpsFilterClientIds: string[] | null = null;
    if (vnpsClass && vnpsClass !== "all") {
      const { data: allMetrics } = await supabase
        .from("client_latest_metrics")
        .select("client_id, vnps");

      if (vnpsClass === "none") {
        // Clients WITHOUT any VNPS data
        const clientsWithVnps = new Set(
          (allMetrics || []).filter((m: any) => m.vnps).map((m: any) => m.client_id)
        );
        // We need all account clients to find those without VNPS
        const { data: allAccountClients } = await supabase
          .from("clients")
          .select("id")
          .eq("account_id", accountId);
        vnpsFilterClientIds = (allAccountClients || [])
          .filter((c: any) => !clientsWithVnps.has(c.id))
          .map((c: any) => c.id);
      } else {
        vnpsFilterClientIds = (allMetrics || [])
          .filter((m: any) => m.vnps?.vnps_class === vnpsClass)
          .map((m: any) => m.client_id);
      }

      if (vnpsFilterClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    // Pre-filter by product if needed
    let productFilterClientIds: string[] | null = null;
    if (productId === "none") {
      // "Sem produto": clientes da conta sem nenhum produto ativo.
      const withProduct = new Set<string>();
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase.from("client_products").select("client_id")
          .eq("account_id", accountId).eq("is_active", true).range(from, from + 999);
        (data || []).forEach((r: any) => withProduct.add(r.client_id));
        if (!data || data.length < 1000) break;
      }
      const ids: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase.from("clients").select("id")
          .eq("account_id", accountId).range(from, from + 999);
        (data || []).forEach((r: any) => { if (!withProduct.has(r.id)) ids.push(r.id); });
        if (!data || data.length < 1000) break;
      }
      productFilterClientIds = ids;
      if (ids.length === 0) return emptyResponse();
    } else if (productId && productId !== "all") {
      const { data: clientProducts } = await supabase
        .from("client_products")
        .select("client_id")
        .eq("account_id", accountId)
        .eq("product_id", productId)
        .eq("is_active", true);

      productFilterClientIds = clientProducts?.map((cp) => cp.client_id) || [];
      if (productFilterClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    const formatDateOnly = (date: Date) => date.toISOString().slice(0, 10);
    const addUtcDays = (date: Date, days: number) => {
      const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      next.setUTCDate(next.getUTCDate() + days);
      return next;
    };
    const todayStr = formatDateOnly(new Date());
    const getExpiringWindow = (filter: string) => {
      if (filter !== "urgent" && filter !== "warning") return null;
      const daysAhead = filter === "urgent" ? 30 : 60;
      return {
        startsOn: todayStr,
        endsOn: formatDateOnly(addUtcDays(new Date(), daysAhead)),
      };
    };

    // Pre-filter by contract status if needed
    let statusContractClientIds: string[] | null = null;
    const statusBasedFilters = ["active", "cancelled", "suspended", "pending", "paused", "ended", "dismissed", "dropout_7d", "scheduled"];

    if (contractFilter === "none") {
      // Clients WITHOUT any contract — use RPC to avoid huge URL when many contracts exist
      const { data: noContractRows, error: noContractErr } = await supabase
        .rpc("get_clients_without_contracts", { p_account_id: accountId });

      if (noContractErr) {
        console.error("Error fetching clients without contracts:", noContractErr.message);
      }

      statusContractClientIds = [
        ...new Set((noContractRows || []).map((c: { client_id: string }) => c.client_id)),
      ];

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    } else if (contractFilter === "expired") {
      const { data: expiredContracts } = await supabase
        .from("client_contracts")
        .select("client_id")
        .eq("account_id", accountId)
        .eq("status", "active")
        .lt("end_date", todayStr);

      statusContractClientIds = [
        ...new Set((expiredContracts || []).map((c) => c.client_id)),
      ];

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    } else if (contractFilter === "urgent" || contractFilter === "warning") {
      // Clients with active contracts expiring only inside the selected window.
      // The final day is included by default: today <= end_date <= today + N days.
      const window = getExpiringWindow(contractFilter)!;

      const { data: expiringContracts } = await supabase
        .from("client_contracts")
        .select("client_id")
        .eq("account_id", accountId)
        .eq("status", "active")
        .gte("end_date", window.startsOn)
        .lte("end_date", window.endsOn);

      statusContractClientIds = [
        ...new Set((expiringContracts || []).map((c) => c.client_id)),
      ];

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    } else if (contractFilter === "ok") {
      // Clients with active contracts that are NOT expiring within 60 days
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 60);
      const futureDateStr = futureDate.toISOString().split("T")[0];

      const { data: okContracts } = await supabase
        .from("client_contracts")
        .select("client_id, end_date")
        .eq("account_id", accountId)
        .eq("status", "active");

      statusContractClientIds = [
        ...new Set(
          (okContracts || [])
            .filter((c) => !c.end_date || c.end_date > futureDateStr)
            .map((c) => c.client_id)
        ),
      ];

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    } else if (isClosedTabFilter(contractFilter)) {
      // Aba Cancelados: contrato cancelado sempre aparece; contrato apenas
      // encerrado não traz quem segue com outro contrato em andamento.
      const rows: { client_id: string; status: string }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase
          .from("client_contracts")
          .select("client_id, status")
          .eq("account_id", accountId)
          .in("status", [...CLOSED_TAB_STATUSES, ...ONGOING_CONTRACT_STATUSES])
          .order("id")
          .range(from, from + 999);
        rows.push(...((data || []) as { client_id: string; status: string }[]));
        if (!data || data.length < 1000) break;
      }
      statusContractClientIds = pickClosedTabClientIds(rows);

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    } else if (
      contractFilter
        .split(",")
        .map((s) => s.trim())
        .every((s) => statusBasedFilters.includes(s)) &&
      contractFilter.length > 0
    ) {
      const statuses = contractFilter
        .split(",")
        .map((s) => s.trim())
        .filter((s) => statusBasedFilters.includes(s));

      const { data: statusContracts } = await supabase
        .from("client_contracts")
        .select("client_id")
        .eq("account_id", accountId)
        .in("status", statuses);

      statusContractClientIds = [
        ...new Set(statusContracts?.map((c) => c.client_id) || []),
      ];

      if (statusContractClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    // Pre-filter by relationship links (clients that have at least one active relationship)
    let linkedClientIds: string[] | null = null;
    if (withLinks) {
      const { data: rels } = await supabase
        .from("client_relationships")
        .select("primary_client_id, related_client_id")
        .eq("account_id", accountId)
        .eq("is_active", true);

      const ids = new Set<string>();
      (rels || []).forEach((r: any) => {
        if (r.primary_client_id) ids.add(r.primary_client_id);
        if (r.related_client_id) ids.add(r.related_client_id);
      });
      linkedClientIds = [...ids];

      if (linkedClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    // Pre-filter pelo uso do Clínica Ryka (último acesso da liberação mais recente de cada cliente)
    let rykaUsageClientIds: string[] | null = null;
    if (rykaUsage) {
      const latest = new Map<string, { status: unknown; ryka_response: unknown }>();
      for (let from = 0; ; from += 1000) {
        const { data: provs, error: provErr } = await supabase
          .from("client_ryka_provisions")
          .select("id, client_id, status, ryka_response")
          .eq("account_id", accountId)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + 999);
        if (provErr) throw provErr;
        (provs || []).forEach((r: any) => { if (!latest.has(r.client_id)) latest.set(r.client_id, r); });
        if (!provs || provs.length < 1000) break;
      }
      rykaUsageClientIds = [...latest].filter(([, r]) => rykaHasAccess(r.status) && rykaUsageLevel(rykaLastUse(r.ryka_response)) === rykaUsage).map(([id]) => id);
      if (rykaUsageClientIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    // Intersect all pre-filter ID sets to build a single .in() filter
    let preFilterIds: string[] | null = null;
    const idSets = [vnpsFilterClientIds, productFilterClientIds, statusContractClientIds, linkedClientIds, rykaUsageClientIds].filter(
      (s): s is string[] => s !== null
    );

    if (idSets.length > 0) {
      // Intersect all sets
      let intersection = new Set(idSets[0]);
      for (let i = 1; i < idSets.length; i++) {
        const nextSet = new Set(idSets[i]);
        intersection = new Set([...intersection].filter((id) => nextSet.has(id)));
      }
      preFilterIds = [...intersection];

      if (preFilterIds.length === 0) {
        if (auth.method === "api_key" && auth.apiKeyId) {
          await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
        }
        return emptyResponse();
      }
    }

    const CLIENT_SELECT = `
        id,
        full_name,
        phone_e164,
        status,
        created_at,
        recent_activity_at,
        company_name,
        tags,
        avatar_url,
        responsible_user_id,
        emails,
        cpf,
        cnpj,
        instagram,
        notes,
        stage_id,
        education,
        education_specialty,
        business_niche,
        differential,
        method_name,
        initial_revenue,
        current_revenue,
        current_revenue_month,
        onboarding_started_at,
        contract_start_date,
        client_products (
          product_id,
          is_active,
          products:product_id (
            id,
            name,
            color
          )
        )
      `;

    const orderColumn = nativeSort.col;
    const orderAscending = nativeSort.asc;
    // Colunas de faturamento: na ordem CRESCENTE os clientes sem preenchimento
    // (null) devem vir agrupados primeiro, seguidos dos zerados, para que o time
    // consiga localizar e completar o cadastro. Na decrescente eles vão para o fim.
    const isRevenueSort = orderColumn === "initial_revenue";
    const orderNullsFirst = isRevenueSort ? orderAscending : false;


    const applyCommonFilters = (q: any) => {
      if (search) {
        // Normalize: strip accents + lowercase to match generated normalized columns
        const stripAccents = (s: string) =>
          s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const raw = search.trim();
        const normalized = stripAccents(raw);
        const searchTerms = normalized
          .split(/\s+/)
          .filter((s: string) => s.length > 0);
        const rawTerms = raw.split(/\s+/).filter((s: string) => s.length > 0);

        // Escapa vírgulas/parênteses que quebrariam a expressão do PostgREST
        const safe = (s: string) => s.replace(/[,()]/g, " ").trim();

        // Busca ampla: nome, contato, empresa, localidade, formação, área de
        // atuação, método, diferencial, instagram, documentos e observações.
        const buildOr = (term: string, rawTerm: string) => {
          const t = safe(term);
          const r = safe(rawTerm || term);
          const parts = [
            `full_name_normalized.ilike.%${t}%`,
            `company_name_normalized.ilike.%${t}%`,
            `phone_e164.ilike.%${t}%`,
            `city.ilike.%${r}%`,
            `state.ilike.%${r}%`,
            `education.ilike.%${r}%`,
            `education_specialty.ilike.%${r}%`,
            `business_niche.ilike.%${r}%`,
            `method_name.ilike.%${r}%`,
            `differential.ilike.%${r}%`,
            `instagram.ilike.%${r}%`,
            `cpf.ilike.%${r}%`,
            `cnpj.ilike.%${r}%`,
            `notes.ilike.%${r}%`,
          ];
          return parts.join(",");
        };

        if (searchTerms.length === 1) {
          q = q.or(buildOr(searchTerms[0], rawTerms[0]));
        } else {
          searchTerms.forEach((term, i) => {
            q = q.or(buildOr(term, rawTerms[i]));
          });
        }
      }

      if (statusFilter) q = q.eq("status", statusFilter);
      if (clientStatus && clientStatus !== "all" && clientStatus !== "no_contract") {
        q = q.eq("status", clientStatus);
      }
      if (responsibleUserId && responsibleUserId !== "all") {
        if (responsibleUserId === "none") q = q.is("responsible_user_id", null);
        else q = q.eq("responsible_user_id", responsibleUserId);
      }
      // Country (DDI) filter: matches phone_e164 by DDI prefix
      if (countryCode && countryCode !== "ALL") {
        if (countryCode === "UNKNOWN") {
          // Não classificável: vazio ou sem '+' (não conseguimos inferir DDI)
          q = q.or("phone_e164.is.null,phone_e164.eq.,phone_e164.not.ilike.+%");
        } else {
          const ddis = COUNTRY_DDI[countryCode];
          if (ddis && ddis.length > 0) {
            // Caso especial: +1 é compartilhado por US/CA/DO. Filtramos só por +1*
            // (sem distinguir entre eles no servidor — UI mostra os dois separados via área-código se necessário).
            const orExpr = ddis.map((d) => `phone_e164.like.+${d}%`).join(",");
            q = q.or(orExpr);
          }
        }
      }
      if (educationFilter && educationFilter !== "all") {
        if (educationFilter === "none") {
          q = q.or("education.is.null,education.eq.");
        } else {
          q = q.eq("education", educationFilter);
        }
      }
      if (areaFilter && areaFilter !== "all") {
        if (areaFilter === "none") {
          q = q.or("business_niche.is.null,business_niche.eq.");
        } else {
          // business_niche pode conter várias áreas separadas por vírgula
          q = q.ilike("business_niche", `%${areaFilter}%`);
        }
      }
      if (specialtyFilter && specialtyFilter !== "all") {
        if (specialtyFilter === "none") {
          q = q.or("education_specialty.is.null,education_specialty.eq.");
        } else {
          q = q.ilike("education_specialty", `%${specialtyFilter}%`);
        }
      }



      // Sem faturamento preenchido: trata nulo e zero como "faltando".
      if (revenueMissing === "initial") {
        q = q.or("initial_revenue.is.null,initial_revenue.eq.0");
      } else if (revenueMissing === "current") {
        q = q.or("current_revenue.is.null,current_revenue.eq.0");
      } else if (revenueMissing === "any") {
        q = q.or(
          "initial_revenue.is.null,initial_revenue.eq.0,current_revenue.is.null,current_revenue.eq.0"
        );
      }


      // Período pela última movimentação registrada na ficha do cliente.
      if (updatedFrom) q = q.gte("recent_activity_at", updatedFrom);
      if (updatedTo) q = q.lte("recent_activity_at", updatedTo);

      // Só os registrados como internos somem da lista; os marcados "Interno"
      // continuam aparecendo (a exclusão do total é feita à parte).
      if (internalHiddenIds.length > 0) {
        q = q.not(
          "id",
          "in",
          `(${internalHiddenIds.map((id) => `"${id}"`).join(",")})`,
        );
      }

      return q;
    };


    let clients: any[] = [];
    let count: number | null = 0;
    let clientsError: any = null;

    // When preFilterIds is large, .in() URL exceeds PostgREST limits.
    // Chunk the queries, merge, sort and paginate in memory.
    const CHUNK_LIMIT = 200;
    if (preFilterIds && preFilterIds.length > CHUNK_LIMIT) {
      const chunks: string[][] = [];
      for (let i = 0; i < preFilterIds.length; i += CHUNK_LIMIT) {
        chunks.push(preFilterIds.slice(i, i + CHUNK_LIMIT));
      }

      const chunkResults = await Promise.all(
        chunks.map((ids) => {
          let q = supabase
            .from("clients")
            .select(CLIENT_SELECT)
            .eq("account_id", accountId)
            .in("id", ids);
          q = applyCommonFilters(q);
          return q;
        })
      );

      const errored = chunkResults.find((r) => r.error);
      if (errored?.error) {
        clientsError = errored.error;
      } else {
        const merged = chunkResults.flatMap((r) => r.data || []);
        if (isMemorySort) {
          // Defer sort/pagination until after enrichment.
          clients = merged;
          count = merged.length;
        } else {
          merged.sort((a: any, b: any) => {
            if (isRevenueSort) {
              const an = a[orderColumn] === null || a[orderColumn] === undefined;
              const bn = b[orderColumn] === null || b[orderColumn] === undefined;
              if (an !== bn) return orderNullsFirst ? (an ? -1 : 1) : (an ? 1 : -1);
              if (an && bn) return 0;
              const diff = Number(a[orderColumn]) - Number(b[orderColumn]);
              return orderAscending ? diff : -diff;
            }
            const av = a[orderColumn] ?? "";
            const bv = b[orderColumn] ?? "";
            if (av < bv) return orderAscending ? -1 : 1;
            if (av > bv) return orderAscending ? 1 : -1;
            return 0;
          });

          count = merged.length;
          clients = merged.slice(offset, offset + limit);
        }
      }
    } else {
      let query = supabase
        .from("clients")
        .select(CLIENT_SELECT, { count: "exact" })
        .eq("account_id", accountId);

      query = applyCommonFilters(query);

      if (preFilterIds && preFilterIds.length > 0) {
        query = query.in("id", preFilterIds);
      }

      if (isMemorySort) {
        // Fetch a large batch, defer sort/pagination until after enrichment.
        query = query.limit(5000);
      } else {
        query = query
          .order(orderColumn, { ascending: orderAscending, nullsFirst: orderNullsFirst })
          .range(offset, offset + limit - 1);
      }

      const result = await query;
      clients = result.data || [];
      count = result.count ?? clients.length;
      clientsError = result.error;
    }

    if (clientsError) {
      console.error("Error fetching clients:", clientsError.message);
      if (auth.method === "api_key" && auth.apiKeyId) {
        await logApiKeyUsage(supabase, auth.apiKeyId, req, 500);
      }
      return new Response(
        JSON.stringify({ error: "Failed to fetch clients" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const clientIds = clients?.map((c) => c.id) || [];

    if (clientIds.length === 0) {
      if (auth.method === "api_key" && auth.apiKeyId) {
        await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
      }
      return new Response(
        JSON.stringify({
          clients: [],
          total: 0,
          limit,
          offset,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Quais dos "Interno" passam nos filtros atuais: eles continuam na lista, mas
    // não podem entrar no total de clientes. São poucos ids, então a consulta é
    // barata e usa exatamente os mesmos filtros da listagem.
    let markedInFilterIds: string[] = [];
    if (internalMarkedIds.length > 0) {
      const candidates =
        preFilterIds && preFilterIds.length > 0
          ? internalMarkedIds.filter((id) => preFilterIds.includes(id))
          : internalMarkedIds;
      if (candidates.length > 0) {
        let markedQuery = supabase
          .from("clients")
          .select("id")
          .eq("account_id", accountId)
          .in("id", candidates);
        markedQuery = applyCommonFilters(markedQuery);
        const markedResult = await markedQuery;
        markedInFilterIds = (
          (markedResult.data as { id: string }[] | null) ?? []
        ).map((row) => row.id);
      }
    }

    // Lê todas as linhas de uma tabela filha, em lotes de ids e páginas de 1000.
    const fetchByClients = async (table: string, columns: string, orderBy: string) => {
      const rows: any[] = [];
      for (let i = 0; i < clientIds.length; i += 150) {
        const ids = clientIds.slice(i, i + 150);
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase
            .from(table)
            .select(columns)
            .in("client_id", ids)
            .order("client_id")
            .order(orderBy)
            .range(from, from + 999);
          if (error) return { data: rows, error };
          rows.push(...(data ?? []));
          if (!data || data.length < 1000) break;
        }
      }
      return { data: rows, error: null };
    };

    // Fetch all enrichment data in parallel
    const [
      metricsResult,
      contractsResult,
      pendingFormsResult,
      teamUsersResult,
      rykaResult,
      revenueHistoryResult,
      clinicsResult,
      rykaStatsResult,
    ] = await Promise.all([
      supabase
        .from("client_latest_metrics")
        .select("client_id, vnps, score, has_conversation, message_count")
        .in("client_id", clientIds),

      supabase
        .from("client_contracts")
        .select("client_id, status, start_date, end_date, value, product_id")
        .eq("account_id", accountId)
        .in("client_id", clientIds)
        .order("created_at", { ascending: false }),

      supabase
        .from("client_form_sends")
        .select(`client_id, sent_at, form_id`)
        .in("client_id", clientIds)
        .is("responded_at", null),

      supabase
        .from("users")
        .select("id, name, email")
        .eq("account_id", accountId),

      supabase
        .from("client_ryka_provisions")
        .select("client_id, status, created_at, ryka_response")
        .in("client_id", clientIds)
        .order("created_at", { ascending: false }),

      fetchByClients("client_revenue_history", "client_id, month, revenue", "month"),

      supabase
        .from("client_clinics")
        .select("client_id, name, is_primary")
        .in("client_id", clientIds),

      fetchByClients("client_ryka_stats", "client_id, period_month, revenue_brl", "period_month"),
    ]);

    // Fetch form titles separately
    const formIds = [
      ...new Set(pendingFormsResult.data?.map((pf) => pf.form_id) || []),
    ];
    let formsMap: Record<string, string> = {};

    if (formIds.length > 0) {
      const { data: forms } = await supabase
        .from("forms")
        .select("id, title")
        .in("id", formIds);

      forms?.forEach((f) => {
        formsMap[f.id] = f.title;
      });
    }

    // Build lookup maps
    const metricsMap = new Map();
    metricsResult.data?.forEach((m) => metricsMap.set(m.client_id, m));

    const contractsMap = new Map();
    contractsResult.data?.forEach((c) => {
      if (!contractsMap.has(c.client_id)) {
        contractsMap.set(c.client_id, {
          status: c.status,
          start_date: c.start_date,
          end_date: c.end_date,
          value: c.value,
          product_id: c.product_id,
        });
      }
    });

    const pendingFormsMap = new Map();
    pendingFormsResult.data?.forEach((pf) => {
      if (!pendingFormsMap.has(pf.client_id)) {
        pendingFormsMap.set(pf.client_id, []);
      }
      pendingFormsMap.get(pf.client_id).push({
        form_title: formsMap[pf.form_id] || "Formulário",
        sent_at: pf.sent_at,
      });
    });

    const teamUsersMap = new Map();
    teamUsersResult.data?.forEach((u) => teamUsersMap.set(u.id, u));

    // Ryka: latest provision per client
    const rykaMap = new Map<string, string>();
    const rykaLoginMap = new Map<string, string | null>();
    const rykaActiveMap = new Map<string, string | null>();
    rykaResult.data?.forEach((r: any) => {
      if (!rykaMap.has(r.client_id)) {
        let s = "pending";
        if (r.status === "success" || r.status === "active") s = "active";
        else if (r.status === "error" || r.status === "failed") s = "error";
        rykaMap.set(r.client_id, s);
        rykaLoginMap.set(r.client_id, s === "active" ? rykaLastLogin(r.ryka_response) : null);
        rykaActiveMap.set(r.client_id, s === "active" ? rykaActiveAt(r.ryka_response) : null);
      }
    });

    // Revenue record: max revenue per client (only >= mentoring start month)
    const revenueRecordMap = new Map<string, { month: string; revenue: number }>();
    revenueHistoryResult.data?.forEach((h: any) => {
      const current = revenueRecordMap.get(h.client_id);
      const rev = Number(h.revenue) || 0;
      if (!current || rev > current.revenue) {
        revenueRecordMap.set(h.client_id, { month: h.month, revenue: rev });
      }
    });

    // Fat. Atual: último mês fechado com valor (equipe + Clínica Ryka).
    const manualRevenueMap = new Map<string, any[]>();
    revenueHistoryResult.data?.forEach((h: any) => {
      const list = manualRevenueMap.get(h.client_id) ?? [];
      list.push(h);
      manualRevenueMap.set(h.client_id, list);
    });
    const rykaRevenueMap = new Map<string, any[]>();
    rykaStatsResult.data?.forEach((r: any) => {
      const list = rykaRevenueMap.get(r.client_id) ?? [];
      list.push(r);
      rykaRevenueMap.set(r.client_id, list);
    });
    const revenueMonthNow = saoPauloMonth();

    // O recorde segue a mesma soma de fontes: o maior valor mensal entre equipe e Clínica Ryka.
    rykaStatsResult.data?.forEach((r: any) => {
      const rev = Number(r.revenue_brl) || 0;
      const current = revenueRecordMap.get(r.client_id);
      if (rev > 0 && (!current || rev > current.revenue)) {
        revenueRecordMap.set(r.client_id, { month: String(r.period_month).slice(0, 7), revenue: rev });
      }
    });

    // Clinics count per client
    const clinicsMap = new Map<string, { count: number; primary: string | null }>();
    clinicsResult.data?.forEach((c: any) => {
      const prev = clinicsMap.get(c.client_id) || { count: 0, primary: null };
      prev.count += 1;
      if (c.is_primary && !prev.primary) prev.primary = c.name;
      clinicsMap.set(c.client_id, prev);
    });

    // Enrich clients with all data
    const enrichedClients = clients?.map((client) => {
      const metrics = metricsMap.get(client.id) || {};
      const contract = contractsMap.get(client.id) || null;
      const responsibleUser = client.responsible_user_id
        ? teamUsersMap.get(client.responsible_user_id)
        : null;
      const clinicsInfo = clinicsMap.get(client.id) || { count: 0, primary: null };
      const currentRevenue = pickCurrentRevenue(
        manualRevenueMap.get(client.id) ?? [],
        rykaRevenueMap.get(client.id) ?? [],
        client,
        revenueMonthNow,
      );

      return {
        ...client,
        current_revenue: currentRevenue.revenue,
        current_revenue_month: currentRevenue.month,
        // Somente produtos ativos alimentam badges/filtros
        products:
          client.client_products
            ?.filter((cp: any) => cp.is_active !== false)
            .map((cp: any) => cp.products)
            .filter(Boolean) || [],
        // Histórico completo (ativos + inativos) para tooltips/detalhes
        products_history:
          client.client_products
            ?.filter((cp: any) => cp.products)
            .map((cp: any) => ({
              product_id: cp.product_id,
              is_active: cp.is_active !== false,
              products: cp.products,
            })) || [],

        vnps: metrics.vnps || null,
        score: metrics.score || null,
        contract: contract,
        has_conversation: metrics.has_conversation || false,
        message_count: metrics.message_count || 0,
        pending_forms: pendingFormsMap.get(client.id) || [],
        responsible_user: responsibleUser,
        ryka_status: rykaMap.get(client.id) || "none",
        ryka_last_login_at: rykaLoginMap.get(client.id) ?? null,
        ryka_active_at: rykaActiveMap.get(client.id) ?? null,
        revenue_record: revenueRecordMap.get(client.id) || null,
        clinics_count: clinicsInfo.count,
        primary_clinic_name: clinicsInfo.primary,
      };
    }) || [];

    // Apply relevance-based sorting when search is active
    let sortedClients = enrichedClients;
    if (search && search.trim().length > 0) {
      const stripAccents = (s: string) =>
        s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const searchLower = stripAccents(search.trim());
      const searchTerms = searchLower.split(/\s+/).filter((s: string) => s.length > 0);

      sortedClients = enrichedClients.map((client) => {
        const nameLower = stripAccents(client.full_name || "");
        let score = 0;

        if (searchTerms.length > 1 && nameLower.includes(searchLower)) {
          score += 100;
        }

        for (const term of searchTerms) {
          if (nameLower.includes(term)) {
            score += 10;
          }
        }

        return { ...client, _relevance: score };
      }).sort((a, b) => {
        if (b._relevance !== a._relevance) return b._relevance - a._relevance;
        return (a.full_name || "").localeCompare(b.full_name || "");
      }).map(({ _relevance, ...client }) => client);
    }

    // Date-based contract filters are already handled by the SQL pre-filter above
    // No need to re-filter here — the pre-filter already restricts client IDs correctly
    let filteredClients = sortedClients;

    // Apply client status filter for "no_contract"
    if (clientStatus === "no_contract") {
      filteredClients = filteredClients.filter((c) => !c.contract);
    }

    // For operation role, filter to only active/pending contracts
    if (userRole === "operation") {
      filteredClients = filteredClients.filter(
        (c) =>
          c.contract?.status === "active" || c.contract?.status === "pending"
      );
    }

    // "Interno" presentes no conjunto contado quando o total vem das próprias
    // linhas (ordenação em memória ou filtros pós-consulta).
    const markedInFiltered = filteredClients.filter((c) =>
      internalMarkedSet.has(c.id),
    ).length;

    // Memory-based sort + pagination (evolution, record).
    let memorySortTotal: number | null = null;
    if (isMemorySort) {
      const asc = sortParam.endsWith("_asc");
      const isEvolution = sortParam.startsWith("evolution");
      const isCurrent = sortParam.startsWith("current");
      filteredClients = [...filteredClients].sort((a: any, b: any) => {
        let av: number, bv: number;
        if (isCurrent) {
          // Sem valor: primeiro na ordem crescente (para completar), por último na decrescente.
          const an = a.current_revenue === null || a.current_revenue === undefined;
          const bn = b.current_revenue === null || b.current_revenue === undefined;
          if (an !== bn) return (an ? -1 : 1) * (asc ? 1 : -1);
          av = Number(a.current_revenue) || 0;
          bv = Number(b.current_revenue) || 0;
        } else if (isEvolution) {
          av = (Number(a.current_revenue) || 0) - (Number(a.initial_revenue) || 0);
          bv = (Number(b.current_revenue) || 0) - (Number(b.initial_revenue) || 0);
        } else {
          av = Number(a.revenue_record?.revenue) || 0;
          bv = Number(b.revenue_record?.revenue) || 0;
        }
        return asc ? av - bv : bv - av;
      });
      memorySortTotal = filteredClients.length;
      filteredClients = filteredClients.slice(offset, offset + limit);
    }

    // Use count from SQL when no post-query filters were applied, otherwise use filtered length
    // contractFilter is already applied as a SQL pre-filter (via statusContractClientIds
    // / date-based client IDs), so `count` from the main query is already accurate for it.
    // Only clientStatus === "no_contract" and userRole === "operation" are real post-query filters.
    const hasPostQueryFilters =
      clientStatus === "no_contract" ||
      userRole === "operation";

    // O total é de clientes: os "Interno" que aparecem na lista ficam fora dele.
    const markedInCounted =
      memorySortTotal !== null || hasPostQueryFilters
        ? markedInFiltered
        : markedInFilterIds.length;

    const totalCount = Math.max(
      0,
      (memorySortTotal !== null
        ? memorySortTotal
        : hasPostQueryFilters
          ? filteredClients.length
          : count || 0) - markedInCounted,
    );

    console.log(
      `Found ${count} clients, returning ${filteredClients.length} enriched`
    );

    // Log API key usage
    if (auth.method === "api_key" && auth.apiKeyId) {
      await logApiKeyUsage(supabase, auth.apiKeyId, req, 200);
    }

    return new Response(
      JSON.stringify({
        clients: filteredClients,
        total: totalCount,
        limit,
        offset,
        team_users: teamUsersResult.data || [],
        // Cadastros da equipe que continuam na lista, mas não são clientes.
        internal_ids: internalMarkedIds,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
