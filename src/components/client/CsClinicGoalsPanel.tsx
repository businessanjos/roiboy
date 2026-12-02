import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Check, History, Loader2, Maximize2, MessageCircle, Minimize2, RefreshCw, Search, Target, Trophy } from "lucide-react";
import { format, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { usePagedList } from "@/hooks/usePagedList";
import { PagerFor } from "@/components/ui/list-pagination";
import { useCsClinicGoalCheckActions, useCsClinicGoalChecks, useCsClinicGoals, type ClinicGoalCheck } from "@/hooks/useCsClinicGoals";
import type { CheckpointRow } from "@/hooks/useClientCheckins";
import { CLINIC_GOAL_BANDS, clinicGoalMissingPercent, clinicGoalProgress, compareClosestToGoal, matchesClinicGoalBand, type ClinicGoalBand } from "@/lib/cs/clinicGoalMetrics";
import { CLINIC_USAGE_FILTERS, clinicUsageLevel, daysSince, formatLastAccess, lastUseAt, matchesClinicUsageFilter, usesClinicRyka, type ClinicUsageFilter } from "@/lib/ryka/clinicUsage";
import { cn } from "@/lib/utils";
import { CsGoalContactSheet, type CsGoalContact } from "./CsGoalContactSheet";
import { ClinicRevenueEditor } from "./ClinicRevenueEditor";
import { ClinicGoalEditor } from "./ClinicGoalEditor";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const monthLabel = (month: string) => format(new Date(`${month}-01T12:00:00`), "MMMM/yyyy", { locale: ptBR });
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toLocaleUpperCase("pt-BR")).join("");
const SORTS = [
  { value: "closest", label: "Mais próximas da meta" },
  { value: "revenue", label: "Maior faturamento" },
  { value: "remaining", label: "Menor valor faltando" },
  { value: "unchecked", label: "Falta dar check" },
  { value: "name", label: "Nome" },
];

type Tone = "reached" | "near" | "open";

function GoalLine({ revenue, goal, tone, editor, goalEditor }: { revenue: number | null; goal: number | null; tone?: Tone; editor?: ReactNode; goalEditor?: ReactNode }) {
  const progress = clinicGoalProgress(revenue, goal);
  const resolved: Tone = tone ?? (progress.reached ? "reached" : (clinicGoalMissingPercent(progress) ?? 100) <= 10 ? "near" : "open");
  const hasGoal = goal !== null && goal > 0;
  return <div className="flex min-w-0 items-center gap-3">
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
        <p className="min-w-0 truncate text-muted-foreground">
          {editor ?? (revenue !== null && <span className="text-sm font-semibold text-foreground">{brl(revenue)}</span>)}
          {goalEditor ? <> {hasGoal ? "de " : "· "}{goalEditor}</> : hasGoal ? `${revenue !== null ? " de " : editor ? " · Meta " : "Meta "}${brl(goal)}` : revenue !== null || editor ? " · Sem meta" : "Sem meta"}
        </p>
        {progress.percent !== null && <span className={cn("shrink-0 text-muted-foreground", progress.reached && "font-medium text-success")}>{progress.reached ? progress.exceeded ? `Superou em ${brl(progress.exceeded)}` : "Meta batida" : `Faltam ${brl(progress.remaining ?? 0)}`}</span>}
      </div>
      <div role="progressbar" aria-label="Progresso da meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, progress.percent ?? 0))} className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", resolved === "reached" ? "bg-success" : resolved === "near" ? "bg-primary" : "bg-muted-foreground/45")} style={{ width: `${Math.min(100, progress.percent ?? 0)}%` }} />
      </div>
    </div>
    <span className={cn("w-[4.25rem] shrink-0 rounded-full py-1 text-center text-xs font-semibold tabular-nums", progress.percent === null ? "font-normal text-muted-foreground" : resolved === "reached" ? "bg-success/15 text-success" : resolved === "near" ? "bg-primary/15 text-foreground" : "bg-muted text-foreground")}>{progress.percent === null ? "—" : `${progress.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</span>
  </div>;
}

function CheckHistory({ name, checks }: { name: string; checks: ClinicGoalCheck[] }) {
  return <Popover>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label={`Histórico de checks de ${name}`}><History className="h-4 w-4" /></Button></PopoverTrigger>
    <PopoverContent align="end" className="w-72 p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Histórico de checks</p>
      <ol className="max-h-64 space-y-2.5 overflow-y-auto border-l pl-3">
        {checks.map(check => <li key={check.id} className="relative text-xs">
          <span className="absolute -left-[15px] top-1.5 h-1.5 w-1.5 rounded-full bg-muted-foreground" />
          <p className="font-medium capitalize">{monthLabel(check.month)}</p>
          <p className="text-muted-foreground">{check.userName} · {format(new Date(check.at), "dd/MM/yyyy HH:mm")}</p>
          <p className="text-muted-foreground">{check.viaRoyZapp ? "Pelo RoyZapp" : "Direto na lista"}</p>
        </li>)}
      </ol>
    </PopoverContent>
  </Popover>;
}

export function CsClinicGoalsPanel({ clients, loading, failed }: { clients: CheckpointRow[]; loading: boolean; failed: boolean }) {
  const thisMonth = format(new Date(), "yyyy-MM");
  const lastMonth = format(subMonths(new Date(), 1), "yyyy-MM");
  // Sempre abre em "Este mês", nas mais próximas de bater a meta.
  const [month, setMonth] = useState(thisMonth);
  const [sort, setSort] = useState("closest");
  const [nameOrder, setNameOrder] = useState<"asc" | "desc">("asc");
  const [band, setBand] = useState<ClinicGoalBand>("all");
  const [search, setSearch] = useState("");
  const [checkFilter, setCheckFilter] = useState("all");
  // Abre só com quem usa de fato o Clínica Ryka (acessou nos últimos 30 dias).
  const [usage, setUsage] = useState<ClinicUsageFilter>("using");
  const [consultant, setConsultant] = usePersistedFilter<string>("cs-clinic-goals", "consultant", "all");
  const [contact, setContact] = useState<CsGoalContact | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [openUnits, setOpenUnits] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const query = useCsClinicGoals(month, clients.map(c => c.client_id));
  const checksQuery = useCsClinicGoalChecks();
  const actions = useCsClinicGoalCheckActions();

  useEffect(() => {
    if (!expanded || contact) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, contact]);

  const consultants = [...new Set(clients.map(c => c.consultant_name).filter((n): n is string => !!n))].sort();
  const months = Array.from({ length: 24 }, (_, i) => format(subMonths(new Date(), i), "yyyy-MM"));
  const allRows = useMemo(() => {
    const byClient = new Map<string, ClinicGoalCheck[]>();
    for (const check of checksQuery.data ?? []) byClient.set(check.clientId, [...(byClient.get(check.clientId) ?? []), check]);
    return clients.map(client => {
      const metrics = query.data?.stats.get(client.client_id);
      const progress = clinicGoalProgress(metrics?.revenue ?? null, metrics?.goal ?? null);
      const checks = byClient.get(client.client_id) ?? [];
      const missing = clinicGoalMissingPercent(progress);
      const tone: Tone = progress.reached ? "reached" : missing !== null && missing <= 10 ? "near" : "open";
      const usageInfo = query.data?.usage?.get(client.client_id);
      return { ...client, metrics, progress, checks, check: checks.find(c => c.month === month), tone, usageInfo, usageLevel: clinicUsageLevel(usageInfo), canEditGoal: !usesClinicRyka(usageInfo) };
    });
  }, [clients, query.data, checksQuery.data, month]);
  const rows = useMemo(() => allRows.filter(row => matchesClinicUsageFilter(row.usageInfo, usage)), [allRows, usage]);

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const base = rows.filter(row => {
    if (consultant !== "all" && row.consultant_name !== consultant) return false;
    if (checkFilter === "pending" && row.check || checkFilter === "done" && !row.check) return false;
    return `${row.full_name} ${row.consultant_name ?? ""} ${row.metrics?.units.map(u => u.name).join(" ") ?? ""}`.toLocaleLowerCase("pt-BR").includes(term);
  });
  const byName = (a: typeof rows[number], b: typeof rows[number]) => a.full_name.localeCompare(b.full_name, "pt-BR");
  const filtered = base.filter(row => matchesClinicGoalBand(row.progress, band)).sort((a, b) => {
    if (sort === "name") return nameOrder === "desc" ? byName(b, a) : byName(a, b);
    if (sort === "revenue") return (b.metrics?.revenue ?? -1) - (a.metrics?.revenue ?? -1) || byName(a, b);
    if (sort === "remaining") return (a.progress.percent === null || a.progress.reached ? Infinity : a.progress.remaining ?? 0) - (b.progress.percent === null || b.progress.reached ? Infinity : b.progress.remaining ?? 0) || compareClosestToGoal(a.progress, b.progress) || byName(a, b);
    if (sort === "unchecked") return Number(!!a.check) - Number(!!b.check) || compareClosestToGoal(a.progress, b.progress) || byName(a, b);
    return compareClosestToGoal(a.progress, b.progress) || byName(a, b);
  });
  const isLoading = loading || query.isLoading;
  const pg = usePagedList(filtered, { resetKey: [month, search, band, consultant, checkFilter, usage, sort, nameOrder], isLoading, defaultPageSize: 50 });
  const measured = rows.filter(r => r.metrics);
  const revenue = measured.reduce((sum, r) => sum + (r.metrics?.revenue ?? 0), 0);
  const hasFilters = band !== "all" || consultant !== "all" || checkFilter !== "all" || usage !== "using" || !!term;
  const usageSummary = usage === "using" ? (rows.length === 1 ? "cliente em uso do Clínica Ryka" : "clientes em uso do Clínica Ryka") : usage === "week" ? "há mais de 1 semana sem acessar" : usage === "month" ? "há mais de 1 mês sem acessar" : usage === "never" ? "sem uso do Clínica Ryka" : rows.length === 1 ? "cliente ativa" : "clientes ativas";
  const clearFilters = () => { setBand("all"); setConsultant("all"); setCheckFilter("all"); setUsage("using"); setSearch(""); };

  const openContact = (row: typeof rows[number]) => {
    const phone = query.data?.phones.get(row.client_id);
    if (!phone) return;
    setContact({ id: row.client_id, name: row.full_name, phone, month, contacted: !!row.check, conversationId: query.data?.conversations.get(row.client_id) });
  };
  const giveCheck = async (row: typeof rows[number]) => {
    if (busy.has(row.client_id)) return;
    setBusy(prev => new Set(prev).add(row.client_id));
    try {
      if (row.check) {
        await actions.undo.mutateAsync(row.check);
        toast.success(`Check desfeito · ${row.full_name}`);
        return;
      }
      const check = await actions.add.mutateAsync({ clientId: row.client_id, month });
      toast.success(`Check registrado · ${row.full_name}`, { action: { label: "Desfazer", onClick: () => actions.undo.mutate(check, { onError: () => toast.error("Não foi possível desfazer o check.") }) } });
    } catch {
      toast.error(row.check ? "Não foi possível desfazer o check. Tente novamente." : "Não foi possível registrar o check. Tente novamente.");
    } finally {
      setBusy(prev => { const next = new Set(prev); next.delete(row.client_id); return next; });
    }
  };
  const toggleUnits = (id: string) => setOpenUnits(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const control = "h-11 w-[calc(50%-0.25rem)] sm:h-9 sm:w-[200px]";
  const cols = "md:grid-cols-[2rem_minmax(0,260px)_minmax(0,1fr)_10rem] xl:grid-cols-[2rem_minmax(0,340px)_minmax(0,1fr)_10rem]";
  const stat = "rounded-lg border bg-card px-3 py-2.5";
  const body = <section className={cn("min-w-0 space-y-3", expanded && "fixed inset-0 z-40 overflow-y-auto bg-background p-4 sm:p-6")} aria-label="Metas e faturamento">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Target className="h-5 w-5" />Metas & faturamento</h1>
        <p className="text-xs text-muted-foreground"><span className="capitalize">{monthLabel(month)}</span> · {rows.length} {usageSummary}</p>
      </div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground sm:h-9 sm:w-9" aria-label="Atualizar" disabled={query.isFetching} onClick={() => { void query.refetch(); void actions.refresh(); }}>{query.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>
        <Button variant="outline" className="h-11 gap-2 sm:h-9" onClick={() => setExpanded(v => !v)}>{expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}{expanded ? "Recolher" : "Expandir"}</Button>
      </div>
    </header>
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <div className={stat}><dt className="text-xs text-muted-foreground">Faturamento</dt><dd className="truncate text-lg font-semibold tabular-nums">{measured.length ? brl(revenue) : "—"}</dd></div>
      <div className={stat}><dt className="text-xs text-muted-foreground">Bateram a meta</dt><dd className="flex items-center gap-1.5 text-lg font-semibold tabular-nums text-success"><Trophy className="h-4 w-4" />{rows.filter(r => r.tone === "reached").length}</dd></div>
      <div className={stat}><dt className="text-xs text-muted-foreground">Faltam até 10%</dt><dd className="text-lg font-semibold tabular-nums">{rows.filter(r => r.tone === "near").length}</dd></div>
      <div className={stat}><dt className="text-xs text-muted-foreground">Checks dados</dt><dd className="text-lg font-semibold tabular-nums">{rows.filter(r => r.check).length}<span className="text-sm font-normal text-muted-foreground"> de {rows.length}</span></dd></div>
    </dl>
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap gap-2 border-b p-3">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-[220px]"><Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground sm:top-2.5" /><Input aria-label="Buscar cliente ou filial" className="h-11 pl-9 sm:h-9" placeholder="Buscar cliente ou filial" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <Select value={month} onValueChange={setMonth}><SelectTrigger className={control} aria-label="Mês"><SelectValue /></SelectTrigger><SelectContent>{months.map(m => <SelectItem key={m} value={m}>{m === thisMonth ? "Este mês" : m === lastMonth ? "Mês passado" : <span className="capitalize">{monthLabel(m)}</span>}</SelectItem>)}</SelectContent></Select>
        <Select value={consultant} onValueChange={setConsultant}><SelectTrigger className={control} aria-label="Consultor"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os consultores</SelectItem>{consultants.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select>
        <Select value={checkFilter} onValueChange={setCheckFilter}><SelectTrigger className={cn(control, "sm:w-[160px]")} aria-label="Check"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os checks</SelectItem><SelectItem value="pending">Falta dar check</SelectItem><SelectItem value="done">Check dado</SelectItem></SelectContent></Select>
        <Select value={usage} onValueChange={value => setUsage(value as ClinicUsageFilter)}><SelectTrigger className={cn(control, "sm:w-[250px]")} aria-label="Uso do Clínica Ryka"><SelectValue /></SelectTrigger><SelectContent>{CLINIC_USAGE_FILTERS.map(option => <SelectItem key={option.value} value={option.value}>{option.label} · {allRows.filter(row => matchesClinicUsageFilter(row.usageInfo, option.value)).length}</SelectItem>)}</SelectContent></Select>
        <Select value={sort} onValueChange={setSort}><SelectTrigger className={cn(control, "sm:w-[210px]")} aria-label="Ordem"><SelectValue /></SelectTrigger><SelectContent>{SORTS.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select>
        {sort === "name" && <div role="group" aria-label="Ordem dos nomes" className="flex h-11 w-full overflow-hidden rounded-md border sm:h-9 sm:w-auto">
          {([["asc", "A a Z"], ["desc", "Z a A"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={nameOrder === value} onClick={() => setNameOrder(value)} className={cn("flex-1 px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-none", nameOrder === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{label}</button>)}
        </div>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2" role="group" aria-label="Faixa da meta">
        {CLINIC_GOAL_BANDS.map(option => <button key={option.value} type="button" aria-pressed={band === option.value} onClick={() => setBand(option.value)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors hover:bg-muted", band === option.value && (option.value === "reached" ? "border-success bg-success/10 text-success hover:bg-success/10" : "border-primary bg-primary/10 text-foreground hover:bg-primary/10"))}>{option.label}<span className="tabular-nums text-muted-foreground">{base.filter(row => matchesClinicGoalBand(row.progress, option.value)).length}</span></button>)}
        {hasFilters && <Button variant="ghost" className="h-8 px-2 text-xs text-muted-foreground" onClick={clearFilters}>Limpar filtros</Button>}
      </div>
      {isLoading ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Carregando clínicas…</p> : failed || query.isError ? <p role="alert" className="px-3 py-8 text-sm text-destructive">Não foi possível atualizar os dados. {query.data ? "A última leitura continua visível." : "Tente novamente em Atualizar."}</p> : null}
      {!isLoading && !failed && <>
        {filtered.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{rows.length ? "Nenhum cliente encontrado com esses filtros." : allRows.length ? "Nenhum cliente nesse uso do Clínica Ryka." : "Nenhum cliente na carteira disponível."}</p>}
        {filtered.length > 0 && <div aria-hidden className={cn("hidden items-center gap-x-4 border-b bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground md:grid", cols)}><span /><span>Cliente</span><span>Faturamento e meta</span><span className="text-right">Check</span></div>}
        {filtered.length > 0 && <ul>{pg.items.map(row => {
          const units = row.metrics?.units ?? [];
          const last = row.check;
          return <li key={row.client_id} className={cn("border-b border-l-2 border-l-transparent last:border-b-0", row.tone === "reached" && "border-l-success bg-success/5", row.tone === "near" && "border-l-primary bg-primary/5")}>
            <div className={cn("grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 md:gap-x-4", cols)}>
              <Avatar className="h-8 w-8"><AvatarImage src={query.data?.photos.get(row.client_id)} alt="" className="object-cover" draggable={false} /><AvatarFallback className="text-[11px]">{initials(row.full_name)}</AvatarFallback></Avatar>
              <div className="min-w-0">
                <Link className="block truncate text-sm font-medium hover:underline" to={`/clients/${row.client_id}?from=checkpoints`}>{row.full_name}</Link>
                <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                  <span className="truncate">{row.consultant_name || "Sem consultor"}</span>
                  {units.length > 1 && <span className="shrink-0">· {units.length - 1} {units.length === 2 ? "filial" : "filiais"}</span>}
                  {row.usageLevel !== "em_uso" && <span className={cn("shrink-0", row.usageLevel === "parada" && "text-destructive")} title={formatLastAccess(row.usageInfo?.lastLoginAt) ? `Último acesso: ${formatLastAccess(row.usageInfo?.lastLoginAt)}` : undefined}>· {row.usageLevel === "sem_uso" || row.usageLevel === "sem_acesso" ? "sem uso" : `${daysSince(lastUseAt(row.usageInfo))} dias sem acessar`}</span>}
                  {last && <span className="hidden shrink-0 xl:inline">· check {last.userName.split(" ")[0]} {format(new Date(last.at), "dd/MM HH:mm")}</span>}
                </p>
              </div>
              <div className="col-span-3 row-start-2 min-w-0 md:col-span-1 md:col-start-3 md:row-start-1"><GoalLine revenue={row.metrics?.revenue ?? null} goal={row.metrics?.goal ?? null} tone={row.tone} editor={<ClinicRevenueEditor clientId={row.client_id} clientName={row.full_name} month={month} value={row.metrics} className="text-sm" />} goalEditor={row.canEditGoal ? <ClinicGoalEditor clientId={row.client_id} clientName={row.full_name} month={month} value={row.metrics} className="text-xs font-normal" /> : undefined} /></div>
              <div className="col-start-3 row-start-1 flex items-center justify-end gap-0.5 md:col-start-4">
                {units.length > 1 && <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label={`Ver filiais de ${row.full_name}`} aria-expanded={openUnits.has(row.client_id)} onClick={() => toggleUnits(row.client_id)}>{openUnits.has(row.client_id) ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>}
                {row.checks.length > 0 && <CheckHistory name={row.full_name} checks={row.checks} />}
                <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label={`Abrir conversa com ${row.full_name}`} disabled={!query.data?.phones.get(row.client_id)} onClick={() => openContact(row)}><MessageCircle className="h-4 w-4" /></Button>
                <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon" aria-label={last ? `Desfazer check de ${row.full_name}` : `Dar check em ${row.full_name}`} aria-pressed={!!last} disabled={busy.has(row.client_id)} onClick={() => giveCheck(row)} className={cn("ml-1 h-9 w-9 rounded-full transition-colors", last ? "border-success/30 bg-success/10 text-success hover:border-success/50 hover:bg-success/20 hover:text-success" : "border-dashed text-muted-foreground hover:border-success/40 hover:bg-success/5 hover:text-success")}>{busy.has(row.client_id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={last ? 2.5 : 1.75} />}</Button></TooltipTrigger><TooltipContent>{last ? "Verificado · clique para desfazer" : "Marcar como verificado"}</TooltipContent></Tooltip>
              </div>
            </div>
            {openUnits.has(row.client_id) && units.length > 1 && <ul className="space-y-2 border-t bg-background/60 px-3 py-2.5">{units.map(unit => <li key={unit.id} className={cn("grid items-center gap-x-4 gap-y-1", cols)}><span className="hidden md:block" /><span className="truncate text-xs">{unit.name}</span><GoalLine revenue={unit.revenue} goal={unit.goal} /></li>)}</ul>}
          </li>;
        })}</ul>}
      </>}
    </div>
    {!isLoading && !failed && <PagerFor state={pg} itemLabel="clientes" />}
  </section>;

  return <>
    {expanded ? createPortal(body, document.body) : body}
    {contact && <CsGoalContactSheet key={`${contact.id}:${contact.month}`} contact={contact} onClose={() => setContact(null)} onConfirmed={() => void actions.refresh()} />}
  </>;
}
