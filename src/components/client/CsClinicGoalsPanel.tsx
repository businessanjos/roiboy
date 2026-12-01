import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, Loader2, MessageCircle, RefreshCw, Search, Target, Trophy } from "lucide-react";
import { format, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { usePagedList } from "@/hooks/usePagedList";
import { PagerFor } from "@/components/ui/list-pagination";
import { useCsClinicGoals } from "@/hooks/useCsClinicGoals";
import type { CheckpointRow } from "@/hooks/useClientCheckins";
import { clinicGoalProgress } from "@/lib/cs/clinicGoalMetrics";
import { cn } from "@/lib/utils";
import { CsGoalContactSheet, type CsGoalContact } from "./CsGoalContactSheet";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function GoalBar({ revenue, goal }: { revenue: number | null; goal: number | null }) {
  const progress = clinicGoalProgress(revenue, goal);
  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <span className="font-semibold tabular-nums">{revenue === null ? "Faturamento indisponível" : brl(revenue)}</span>
      <span className="text-muted-foreground">{goal === null || goal <= 0 ? "Sem meta informada" : `Meta ${brl(goal)}`}</span>
    </div>
    <progress aria-label="Progresso da meta" max={100} value={Math.min(100, progress.percent ?? 0)} className={cn("block h-3 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-value]:bg-primary", progress.reached && "[&::-moz-progress-bar]:bg-success [&::-webkit-progress-value]:bg-success")} />
    <div className="flex flex-wrap justify-between gap-2 text-xs">
      <span className={progress.reached ? "font-medium text-success" : "text-muted-foreground"}>{progress.percent === null ? "Aguardando dados do Clínica Ryka" : progress.reached ? progress.exceeded ? `Superou em ${brl(progress.exceeded)}` : "Meta atingida" : `Faltam ${brl(progress.remaining ?? 0)}`}</span>
      {progress.percent !== null && <span className="font-semibold tabular-nums">{progress.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
    </div>
  </div>;
}

export function CsClinicGoalsPanel({ clients, loading, failed }: { clients: CheckpointRow[]; loading: boolean; failed: boolean }) {
  const [month, setMonth] = usePersistedFilter<string>("cs-clinic-goals", "month", format(new Date(), "yyyy-MM"));
  const [search, setSearch] = usePersistedFilter<string>("cs-clinic-goals", "search", "");
  const [status, setStatus] = usePersistedFilter<string>("cs-clinic-goals", "status", "all");
  const [consultant, setConsultant] = usePersistedFilter<string>("cs-clinic-goals", "consultant", "all");
  const [contactFilter, setContactFilter] = usePersistedFilter<string>("cs-clinic-goals", "contact", "all");
  const [contact, setContact] = useState<CsGoalContact | null>(null);
  const query = useCsClinicGoals(month, clients.map(c => c.client_id));
  const consultants = [...new Set(clients.map(c => c.consultant_name).filter((n): n is string => !!n))].sort();
  const months = [...new Set([month, ...Array.from({ length: 24 }, (_, i) => format(subMonths(new Date(), i), "yyyy-MM"))])].sort().reverse();
  const rows = clients.map(client => ({ ...client, metrics: query.data?.stats.get(client.client_id), contacted: query.data?.contacts.has(client.client_id) ?? false }));
  const filtered = rows.filter(row => {
    const progress = clinicGoalProgress(row.metrics?.revenue ?? null, row.metrics?.goal ?? null);
    if (consultant !== "all" && row.consultant_name !== consultant) return false;
    if (contactFilter === "pending" && row.contacted || contactFilter === "done" && !row.contacted) return false;
    if (status === "reached" && !progress.reached) return false;
    if (status === "pending" && (progress.percent === null || progress.reached)) return false;
    if (status === "missing" && progress.percent !== null) return false;
    return `${row.full_name} ${row.consultant_name ?? ""} ${row.metrics?.units.map(u => u.name).join(" ") ?? ""}`.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"));
  });
  const isLoading = loading || query.isLoading;
  const pg = usePagedList(filtered, { resetKey: [month, search, status, consultant, contactFilter], isLoading });
  const measured = rows.filter(r => r.metrics);
  const reached = measured.filter(r => clinicGoalProgress(r.metrics?.revenue ?? null, r.metrics?.goal ?? null).reached).length;
  const revenue = measured.reduce((sum, r) => sum + (r.metrics?.revenue ?? 0), 0);
  const openContact = (row: typeof rows[number]) => {
    const phone = query.data?.phones.get(row.client_id);
    if (!phone) return;
    setContact({ id: row.client_id, name: row.full_name, phone, month, contacted: row.contacted, conversationId: query.data?.conversations.get(row.client_id) });
  };

  return <section className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-2xl font-semibold"><Target className="h-5 w-5" />Metas & faturamento</h1><p className="mt-1 text-sm text-muted-foreground">Clínica Ryka · acompanhamento da carteira</p></div>
      <Button variant="outline" className="h-11 gap-2" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Atualizar</Button>
    </header>
    <div className="grid gap-4 border-y py-4 sm:grid-cols-3">
      <div><p className="text-xs text-muted-foreground">Faturamento informado</p><p className="mt-1 text-2xl font-semibold tabular-nums">{measured.length ? brl(revenue) : "—"}</p><p className="text-xs text-muted-foreground">{measured.length} de {rows.length} clientes com dados</p></div>
      <div><p className="text-xs text-muted-foreground">Metas atingidas</p><p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-success"><Trophy className="h-5 w-5" />{measured.length ? reached : "—"}</p></div>
      <div><p className="text-xs text-muted-foreground">Contatos realizados nesta competência</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rows.filter(r => r.contacted).length}<span className="ml-2 text-sm font-normal text-muted-foreground">de {rows.length}</span></p></div>
    </div>
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-0 flex-1 basis-full sm:basis-[240px]"><Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Buscar cliente ou filial" className="h-11 pl-9 text-base" placeholder="Buscar cliente ou filial" value={search} onChange={e => setSearch(e.target.value)} /></div>
      <Select value={month} onValueChange={setMonth}><SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Competência"><SelectValue /></SelectTrigger><SelectContent>{months.map(m => <SelectItem key={m} value={m}>{format(new Date(`${m}-01T12:00:00`), "MMMM/yyyy", { locale: ptBR })}</SelectItem>)}</SelectContent></Select>
      <Select value={status} onValueChange={setStatus}><SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Situação da meta"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as metas</SelectItem><SelectItem value="reached">Meta atingida</SelectItem><SelectItem value="pending">Meta não atingida</SelectItem><SelectItem value="missing">Dados indisponíveis</SelectItem></SelectContent></Select>
      <Select value={consultant} onValueChange={setConsultant}><SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Consultor"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os consultores</SelectItem>{consultants.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select>
      <Select value={contactFilter} onValueChange={setContactFilter}><SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Contato realizado"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os contatos</SelectItem><SelectItem value="pending">Falta contatar</SelectItem><SelectItem value="done">Contato realizado</SelectItem></SelectContent></Select>
    </div>
    {isLoading ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Carregando clínicas…</p> : failed || query.isError ? <p role="alert" className="py-8 text-destructive">Não foi possível atualizar os dados. {query.data ? "A última leitura continua visível." : "Tente novamente em Atualizar."}</p> : measured.length === 0 ? <p className="border-l-2 border-warning pl-3 text-sm text-muted-foreground">Não há faturamento e metas importados do Clínica Ryka para esta competência. Os valores não foram substituídos por lançamentos manuais.</p> : null}
    {!isLoading && !failed && <>
      {filtered.length === 0 && <p className="py-10 text-center text-muted-foreground">{rows.length ? "Nenhum cliente encontrado com esses filtros." : "Nenhum cliente na carteira disponível."}</p>}
      <div className="grid gap-3 xl:grid-cols-2">{pg.items.map(row => {
        const progress = clinicGoalProgress(row.metrics?.revenue ?? null, row.metrics?.goal ?? null);
        return <article key={row.client_id} className="min-w-0 space-y-4 rounded-lg border bg-card p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link className="break-words font-semibold hover:underline" to={`/clients/${row.client_id}?from=checkpoints`}>{row.full_name}</Link><p className="mt-1 text-xs text-muted-foreground">{row.consultant_name || "Sem consultor"}</p></div>{progress.reached && <Badge variant="outline" className="shrink-0 border-success/30 text-success"><Trophy className="mr-1 h-3.5 w-3.5" />Meta atingida</Badge>}</div>
          <GoalBar revenue={row.metrics?.revenue ?? null} goal={row.metrics?.goal ?? null} />
          {!!row.metrics?.units.length && <details className="border-t pt-3"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><ChevronDown className="h-4 w-4" />Matriz e filiais ({row.metrics.units.length})</summary><div className="space-y-4 pt-2">{row.metrics.units.map(unit => <div key={unit.id}><p className="mb-2 text-sm font-medium">{unit.name}</p><GoalBar revenue={unit.revenue} goal={unit.goal} /></div>)}</div></details>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><span className="text-xs text-muted-foreground">{row.metrics ? `Clínica Ryka · ${format(new Date(row.metrics.updatedAt), "dd/MM HH:mm")}` : "Sem dados importados"}</span><Button variant={row.contacted ? "ghost" : "outline"} className={cn("h-11 gap-2", row.contacted && "text-success")} disabled={!query.data?.phones.get(row.client_id)} onClick={() => openContact(row)}>{row.contacted ? <Check className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}{row.contacted ? "Contato realizado" : progress.reached ? "Parabenizar" : "Conversar"}</Button></div>
        </article>;
      })}</div>
      <PagerFor state={pg} itemLabel="clientes" />
    </>}
    {contact && <CsGoalContactSheet key={`${contact.id}:${contact.month}`} contact={contact} onClose={() => setContact(null)} onConfirmed={() => query.refetch()} />}
  </section>;
}