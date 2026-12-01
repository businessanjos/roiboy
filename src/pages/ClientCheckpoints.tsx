import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarCheck, CalendarDays, ChevronDown, Download, FileText, Loader2, MoreHorizontal, Plus, RefreshCw, Search, SlidersHorizontal, Target, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useCheckinsReport, useCheckpointsPanel } from "@/hooks/useClientCheckins";
import { ClientInteractionDetailsDialog } from "@/components/client/ClientInteractionDetailsDialog";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { usePagedList } from "@/hooks/usePagedList";
import { PagerFor } from "@/components/ui/list-pagination";
import { ClientCheckinDialog } from "@/components/client/ClientCheckinDialog";
import { ClientCheckinsReportDialog } from "@/components/client/ClientCheckinsReportDialog";
import { CsClinicGoalsPanel } from "@/components/client/CsClinicGoalsPanel";
import {
  CHECKIN_CHANNELS,
  CHECKPOINT_STATUS_LABELS,
  CHECKPOINT_STATUS_STYLES,
  getCheckpointState,
  type CheckpointStatus,
} from "@/lib/cs/checkins";
import {
  CHECKIN_CSV_HEADERS,
  buildCsv,
  checkinToCsvRow,
  downloadCsv,
  fileStamp,
} from "@/lib/cs/checkinsExport";


type FilterKey = "todos" | CheckpointStatus | "sem_interacao_15";

const SILENCE_DAYS = 15;

/** Dias desde a última interação (checkpoint, contato ou conversa no RoyZapp). */
function daysSince(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export default function ClientCheckpoints() {
  const { data = [], isLoading, error, refetch } = useCheckpointsPanel();
  const [view, setView] = usePersistedFilter<string>("checkpoints", "view", "checkpoints");
  // Avisos de meta abrem direto em Metas & faturamento.
  const goalsLink = new URLSearchParams(useLocation().search).get("view") === "goals";
  useEffect(() => { if (goalsLink) setView("goals"); }, [goalsLink]); // eslint-disable-line react-hooks/exhaustive-deps
  const [details, setDetails] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = usePersistedFilter<string>("checkpoints", "search", "");
  const [filter, setFilter] = usePersistedFilter<FilterKey>("checkpoints", "status", "todos");
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [report, setReport] = useState<{ id: string; name: string } | null>(null);

  // Filtros de período/canal usados nos relatórios e exportações
  // (persistidos para sobreviver à ida e volta da ficha do cliente)
  const [from, setFrom] = usePersistedFilter<string>("checkpoints", "from", "");
  const [to, setTo] = usePersistedFilter<string>("checkpoints", "to", "");
  const [channel, setChannel] = usePersistedFilter<string>("checkpoints", "channel", "todos");
  const [sortBy, setSortBy] = usePersistedFilter<"oldest" | "recent" | "name_asc" | "name_desc">("checkpoints", "sort", "oldest");


  const detailed = useCheckinsReport({ from: from || null, to: to || null, channel, enabled: true });

  const clientDetailSearch = useMemo(() => {
    const params = new URLSearchParams({ from: "checkpoints" });
    if (from) params.set("period_from", from);
    if (to) params.set("period_to", to);
    if (channel && channel !== "todos") params.set("channel", channel);
    return `?${params.toString()}`;
  }, [from, to, channel]);



  const rows = useMemo(() => {
    return data
      .map((r) => {
        // Toda conversa com o cliente vale como checkpoint: usamos a última
        // interação (checkpoint, contato registrado ou conversa no RoyZapp).
        const interactionAt = r.last_interaction_at ?? r.last_checkpoint_at;
        const days = daysSince(interactionAt);
        return {
          ...r,
          interactionAt,
          daysSinceInteraction: days,
          silent: days === null || days >= SILENCE_DAYS,
          state: getCheckpointState(interactionAt),
        };
      })
      .sort((a, b) => {
        const order: Record<CheckpointStatus, number> = {
          vencido: 0,
          sem_registro: 1,
          atencao: 2,
          em_dia: 3,
        };
        return order[a.state.status] - order[b.state.status];
      });
  }, [data]);

  const counts = useMemo(() => {
    const c: Record<CheckpointStatus, number> = { vencido: 0, sem_registro: 0, atencao: 0, em_dia: 0 };
    rows.forEach((r) => (c[r.state.status] += 1));
    return c;
  }, [rows]);

  const silentCount = useMemo(() => rows.filter((r) => r.silent).length, [rows]);

  // Chips de situação: substituem as abas roláveis (sem barra de rolagem lateral).
  const statusChips: { key: FilterKey; label: string; aria?: string; count: number }[] = [
    { key: "todos", label: "Todos", count: rows.length },
    { key: "vencido", label: "Vencidos", count: counts.vencido },
    { key: "sem_registro", label: "Sem registro", count: counts.sem_registro },
    { key: "atencao", label: "Em breve", count: counts.atencao },
    { key: "em_dia", label: "Em dia", count: counts.em_dia },
    { key: "sem_interacao_15", label: "15+ dias", aria: "15+ dias sem interação", count: silentCount },
  ];

  const filtered = rows.filter((r) => {
    if (filter === "sem_interacao_15") {
      if (!r.silent) return false;
    } else if (filter !== "todos" && r.state.status !== filter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.full_name?.toLowerCase().includes(q) ||
      (r.consultant_name || "").toLowerCase().includes(q)
    );
  }).sort((a, b) => {
    if (sortBy === "name_asc") return String(a.full_name || "").localeCompare(String(b.full_name || ""), "pt-BR");
    if (sortBy === "name_desc") return String(b.full_name || "").localeCompare(String(a.full_name || ""), "pt-BR");
    // Cronológico pela última interação; sem interação conta como a mais antiga.
    const ta = a.interactionAt ? new Date(a.interactionAt).getTime() : -Infinity;
    const tb = b.interactionAt ? new Date(b.interactionAt).getTime() : -Infinity;
    if (ta === tb) return 0;
    return sortBy === "recent" ? (tb > ta ? 1 : -1) : (ta > tb ? 1 : -1);
  });

  const pg = usePagedList(filtered, { resetKey: [filter, search, sortBy], isLoading });

  const exportPanel = () => {
    const csv = buildCsv(
      ["Cliente", "Consultor", "Status do cliente", "Último checkpoint", "Próximo checkpoint", "Situação", "Último contato", "Resumo do último contato"],
      filtered.map((r) => [
        r.full_name,
        r.consultant_name || "",
        r.status || "",
        r.last_checkpoint_at ? format(new Date(r.last_checkpoint_at), "dd/MM/yyyy") : "",
        r.state.nextDueAt ? format(new Date(r.state.nextDueAt), "dd/MM/yyyy") : "",
        CHECKPOINT_STATUS_LABELS[r.state.status],
        r.last_contact_at ? format(new Date(r.last_contact_at), "dd/MM/yyyy") : "",
        r.last_summary || "",
      ])
    );
    downloadCsv(`checkpoints_painel_${fileStamp()}.csv`, csv);
  };

  const exportDetailed = () => {
    const visible = new Set(filtered.map((r) => r.client_id));
    const rowsToExport = (detailed.data || []).filter((r) => visible.has(r.client_id));
    const csv = buildCsv(CHECKIN_CSV_HEADERS, rowsToExport.map((r) => checkinToCsvRow(r)));
    downloadCsv(`checkpoints_registros_${fileStamp()}.csv`, csv);
  };

  const refreshAll = () => { refetch(); detailed.refetch(); };
  const detailedEmpty = detailed.isLoading || (detailed.data || []).length === 0;
  const recordsLabel = detailed.isLoading
    ? "Carregando registros..."
    : `${(detailed.data || []).length} registro(s) no período/canal selecionado`;
  const activePeriodFilters = (from ? 1 : 0) + (to ? 1 : 0) + (channel && channel !== "todos" ? 1 : 0);

  /** Resumo curto do período/canal para o gatilho discreto do popover. */
  const periodSummary = useMemo(() => {
    const d = (iso: string) => format(parseISO(iso), "dd/MM/yy");
    const base =
      !from && !to
        ? "Todo o período"
        : from && to
          ? `${d(from)} – ${d(to)}`
          : from
            ? `A partir de ${d(from)}`
            : `Até ${d(to)}`;
    const ch =
      channel && channel !== "todos"
        ? CHECKIN_CHANNELS.find((c) => c.value === channel)?.label || channel
        : null;
    return ch ? `${base} · ${ch}` : base;
  }, [from, to, channel]);

  const recordsShort = detailed.isLoading
    ? "…"
    : `${(detailed.data || []).length.toLocaleString("pt-BR")} registros`;

  const clearPeriod = () => {
    setFrom("");
    setTo("");
    setChannel("todos");
  };


  const periodFields = (prefix: string) => (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-from`} className="text-xs">De</Label>
        <Input id={`${prefix}-from`} type="date" className="h-11 md:h-10" value={from} onChange={(e) => setFrom(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-to`} className="text-xs">Até</Label>
        <Input id={`${prefix}-to`} type="date" className="h-11 md:h-10" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Canal</Label>
        <Select value={channel} onValueChange={setChannel}>
          <SelectTrigger className="h-11 md:h-10" aria-label="Canal"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os canais</SelectItem>
            {CHECKIN_CHANNELS.map((c) => (
              <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );

  return (
    <div className="w-full min-w-0 space-y-4 px-4 py-4 sm:px-5 lg:px-6 lg:py-6">
      <div className="grid w-full grid-cols-2 gap-2 border-b border-border pb-4" role="group" aria-label="Área de acompanhamento">
        <Button
          variant={view !== "goals" ? "secondary" : "ghost"}
          className="h-auto min-h-11 min-w-0 gap-2 whitespace-normal px-3 py-2 text-xs sm:text-sm"
          aria-pressed={view !== "goals"}
          onClick={() => setView("checkpoints")}
        >
          <CalendarCheck className="h-4 w-4 shrink-0" />
          <span>Checkpoints quinzenais</span>
        </Button>
        <Button
          variant={view === "goals" ? "secondary" : "ghost"}
          className="h-auto min-h-11 min-w-0 gap-2 whitespace-normal px-3 py-2 text-xs sm:text-sm"
          aria-pressed={view === "goals"}
          onClick={() => setView("goals")}
        >
          <Target className="h-4 w-4 shrink-0" />
          <span>Metas & faturamento</span>
        </Button>
      </div>
      {view === "goals" ? <CsClinicGoalsPanel clients={data} loading={isLoading} failed={!!error} /> : <>
      {/* Mobile: linha contextual (o cabeçalho do app já mostra "Checkpoints") */}
      <div className="flex items-center justify-between gap-3 md:hidden">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Acompanhamento quinzenal</p>
          <p className="text-xs text-muted-foreground">Um checkpoint a cada 15 dias.</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Mais ações">
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem className="min-h-11" disabled={filtered.length === 0} onSelect={exportPanel}>
              <Download className="h-4 w-4 mr-2" /> CSV do painel
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={detailedEmpty} onSelect={exportDetailed}>
              {detailed.isLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
              CSV dos registros
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={isLoading} onSelect={refreshAll}>
              {isLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Atualizar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Breadcrumb className="hidden md:block">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/clients">Customer Success</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Checkpoints quinzenais</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="hidden md:flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <CalendarCheck className="h-5 w-5" />
            Checkpoints quinzenais
          </h1>
          <p className="text-sm text-muted-foreground">
            Todo cliente precisa de um checkpoint a cada 15 dias.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportPanel} disabled={filtered.length === 0}>
            <Download className="h-4 w-4 mr-2" />
            CSV do painel
          </Button>
          <Button variant="outline" onClick={exportDetailed} disabled={detailedEmpty}>
            {detailed.isLoading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            CSV dos registros
          </Button>
          <Button variant="outline" onClick={refreshAll} disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Atualizar
          </Button>
        </div>
      </div>

      {/* KPIs: mobile 2 colunas compactas + faixa; desktop 5 cards */}
      <div className="grid grid-cols-2 gap-2.5 md:hidden">
        <MiniKpi label="Vencidos" value={counts.vencido} tone="text-destructive" />
        <MiniKpi label="Sem registro" value={counts.sem_registro} tone="text-muted-foreground" />
        <MiniKpi label="Vence em breve" value={counts.atencao} tone="text-warning" />
        <MiniKpi label="Em dia" value={counts.em_dia} tone="text-success" />
        <div className="col-span-2 flex items-center justify-between rounded-xl border border-border/60 bg-card px-3 py-2.5 shadow-sm">
          <span className="text-xs text-muted-foreground">15+ dias sem interação</span>
          <span className="text-base font-semibold tabular-nums text-destructive">{silentCount}</span>
        </div>
      </div>
      <div className="hidden md:grid gap-3 md:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Vencidos" value={counts.vencido} tone="text-destructive" />
        <Kpi label="Sem registro" value={counts.sem_registro} tone="text-muted-foreground" />
        <Kpi label="Vence em breve" value={counts.atencao} tone="text-warning" />
        <Kpi label="Em dia" value={counts.em_dia} tone="text-success" />
        <Kpi label="15+ dias sem interação" value={silentCount} tone="text-destructive" />
      </div>

      <Card className="shadow-card min-w-0">
        <CardHeader className="p-3 pb-3 space-y-3 md:p-6 md:pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Clientes ({filtered.length})</CardTitle>
            <div className="hidden md:flex items-center gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Filtrar por período e canal"
                    className="h-8 gap-1.5 px-2.5 text-xs font-normal text-muted-foreground hover:text-foreground"
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    <span className="max-w-[220px] truncate">{periodSummary}</span>
                    {activePeriodFilters > 0 && (
                      <Badge variant="secondary" className="h-4 px-1 text-[10px] leading-4">
                        {activePeriodFilters}
                      </Badge>
                    )}
                    <ChevronDown className="h-3 w-3 opacity-60" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-auto min-w-[300px] p-3">
                  <div className="grid gap-2.5 sm:grid-cols-3">{periodFields("cp-pop")}</div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <span className="text-xs text-muted-foreground">{recordsShort}</span>
                    {activePeriodFilters > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={clearPeriod}
                      >
                        <X className="h-3 w-3 mr-1" />
                        Limpar
                      </Button>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="h-11 md:hidden" aria-label="Filtros de período e canal">
                  <SlidersHorizontal className="h-4 w-4 mr-1.5" />
                  Filtros
                  {activePeriodFilters > 0 && (
                    <Badge variant="secondary" className="ml-1.5 h-5 px-1.5 text-[10px]">{activePeriodFilters}</Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto">
                <SheetHeader className="text-left">
                  <SheetTitle>Filtros</SheetTitle>
                  <SheetDescription>Período e canal usados nos relatórios e no CSV dos registros.</SheetDescription>
                </SheetHeader>
                <div className="mt-4 grid gap-3">{periodFields("cp-mobile")}</div>
                <p className="mt-3 text-xs text-muted-foreground">{recordsLabel}</p>
                <SheetClose asChild>
                  <Button className="mt-4 h-11 w-full">Concluir</Button>
                </SheetClose>
              </SheetContent>
            </Sheet>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-0 md:min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9 h-11 md:h-10"
                aria-label="Buscar cliente ou consultor"
                placeholder="Buscar cliente ou consultor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="h-11 md:h-10 w-full sm:w-[220px]" aria-label="Ordenar por">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="oldest">Mais antigos primeiro</SelectItem>
                <SelectItem value="recent">Mais recentes primeiro</SelectItem>
                <SelectItem value="name_asc">Nome (A → Z)</SelectItem>
                <SelectItem value="name_desc">Nome (Z → A)</SelectItem>
              </SelectContent>
            </Select>
            <div
              className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto"
              role="group"
              aria-label="Filtrar por situação do checkpoint"
            >
              {statusChips.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  aria-pressed={filter === opt.key}
                  aria-label={opt.aria}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                    filter === opt.key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/70 bg-card text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  {opt.label}
                  <span className={cn("tabular-nums", filter === opt.key ? "opacity-80" : "opacity-60")}>
                    {opt.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-3 pt-0 md:p-6 md:pt-0">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p className="text-sm text-destructive py-8 text-center">
              Não foi possível carregar os checkpoints: {(error as Error).message}
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Nenhum cliente encontrado com esse filtro.
            </p>

          ) : (
            <>
            <ul className="divide-y divide-border/60 md:hidden">
              {pg.items.map((r) => (
                <li key={r.client_id} className="py-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/clients/${r.client_id}${clientDetailSearch}`}
                        className="block py-1 line-clamp-2 break-words text-[15px] font-medium leading-snug hover:underline"
                      >
                        {r.full_name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{r.consultant_name || "Sem consultor"}</p>
                    </div>
                    <Badge variant="outline" className={cn("shrink-0 text-[11px]", CHECKPOINT_STATUS_STYLES[r.state.status])}>
                      {CHECKPOINT_STATUS_LABELS[r.state.status]}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {r.interactionAt ? (
                      <>
                        Última interação {format(new Date(r.interactionAt), "dd/MM", { locale: ptBR })}{" "}
                        <span className={r.silent ? "text-destructive" : undefined}>
                          ({r.daysSinceInteraction === 0 ? "hoje" : `há ${r.daysSinceInteraction}d`})
                        </span>
                        {" "}<button type="button" className="ml-1 text-primary underline-offset-2 hover:underline" onClick={() => setDetails({ id: r.client_id, name: r.full_name })}>ver detalhes</button>
                      </>
                    ) : (
                      <span className="text-destructive">Sem interação</span>
                    )}
                    {" · "}Últ. checkpoint {r.last_checkpoint_at ? format(new Date(r.last_checkpoint_at), "dd/MM", { locale: ptBR }) : "—"}
                    {" · "}Próximo {r.state.nextDueAt ? format(new Date(r.state.nextDueAt), "dd/MM", { locale: ptBR }) : "—"}
                  </p>
                  {r.last_summary && (
                    <p className="mt-1 line-clamp-1 text-xs">{r.last_summary}</p>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button variant="ghost" className="h-11" onClick={() => setReport({ id: r.client_id, name: r.full_name })}>
                      <FileText className="h-4 w-4 mr-1.5" /> Histórico
                    </Button>
                    <Button variant="outline" className="h-11" onClick={() => setTarget({ id: r.client_id, name: r.full_name })}>
                      <Plus className="h-4 w-4 mr-1.5" /> Registrar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Consultor</TableHead>
                    <TableHead>Última interação</TableHead>
                    <TableHead>Próximo</TableHead>
                    <TableHead>Último contato</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pg.items.map((r) => (
                    <TableRow key={r.client_id}>
                      <TableCell className="font-medium">
                        <Link to={`/clients/${r.client_id}${clientDetailSearch}`} className="hover:underline">
                          {r.full_name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{r.consultant_name || "—"}</TableCell>
                      <TableCell>
                        {r.interactionAt ? (
                          <button
                            type="button"
                            onClick={() => setDetails({ id: r.client_id, name: r.full_name })}
                            title="Ver detalhes da interação"
                            className="text-sm text-left underline-offset-2 hover:underline"
                          >
                            {format(new Date(r.interactionAt), "dd/MM/yyyy", { locale: ptBR })}
                            <span
                              className={cn(
                                "ml-2 text-xs",
                                r.silent ? "text-destructive" : "text-muted-foreground",
                              )}
                            >
                              {r.daysSinceInteraction === 0
                                ? "hoje"
                                : `há ${r.daysSinceInteraction} dia(s)`}
                            </span>
                          </button>
                        ) : (
                          <span className="text-destructive text-sm">Sem interação</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {r.state.nextDueAt
                          ? format(new Date(r.state.nextDueAt), "dd/MM/yyyy", { locale: ptBR })
                          : "—"}
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        {r.last_contact_at ? (
                          <div className="truncate text-sm">
                            <span className="text-muted-foreground">
                              {format(new Date(r.last_contact_at), "dd/MM", { locale: ptBR })} ·{" "}
                            </span>
                            {r.last_summary}
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn("text-xs", CHECKPOINT_STATUS_STYLES[r.state.status])}
                        >
                          {CHECKPOINT_STATUS_LABELS[r.state.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setReport({ id: r.client_id, name: r.full_name })}
                            title={`Histórico de ${r.full_name}`}
                            aria-label={`Histórico de ${r.full_name}`}
                            className="h-9 w-9 p-0"
                          >
                            <FileText className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setTarget({ id: r.client_id, name: r.full_name })}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Registrar
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
          {!isLoading && !error && filtered.length > 0 && <PagerFor state={pg} itemLabel="clientes" />}
        </CardContent>
      </Card>

      {target && (
        <ClientCheckinDialog
          open={!!target}
          onOpenChange={(o) => !o && setTarget(null)}
          clientId={target.id}
          clientName={target.name}
          onSaved={() => { refetch(); detailed.refetch(); }}
        />
      )}

      {details && (
        <ClientInteractionDetailsDialog
          open={!!details}
          onOpenChange={(o) => !o && setDetails(null)}
          clientId={details.id}
          clientName={details.name}
        />
      )}

      {report && (
        <ClientCheckinsReportDialog
          open={!!report}
          onOpenChange={(o) => !o && setReport(null)}
          clientId={report.id}
          clientName={report.name}
          defaultFrom={from || null}
          defaultTo={to || null}
          defaultChannel={channel}
        />
      )}
      </>}
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <Card className="shadow-card">
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={cn("text-2xl font-semibold mt-1", tone)}>{value}</p>
      </CardContent>
    </Card>
  );
}

function MiniKpi({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-3 shadow-sm">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-2xl font-semibold leading-tight tabular-nums", tone)}>{value}</p>
    </div>
  );
}
