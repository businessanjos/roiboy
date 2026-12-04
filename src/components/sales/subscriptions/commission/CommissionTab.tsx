import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Archive, BadgeCheck, Banknote, ChevronDown, CircleDollarSign, Download, Hourglass, Loader2, Receipt, Search, ShieldCheck, SlidersHorizontal, Users, Wallet, X } from "lucide-react";
import { COMMISSION_METHODS, CR_COMMISSION_TIERS, CR_EXTERNAL_COMMISSION_TIERS, listInstallments, nextCommissionTier, type CommissionMethod } from "../../../../../supabase/functions/_shared/crCommission";
import { addMonths, formatBRL, monthLabel, monthLongLabel, type PayPortfolio } from "@/lib/sales/payPortfolio";
import {
  COMMISSION_METHOD_LABEL, CR_COMMISSION_START, STATUS_LABEL, STATUS_ORDER, assignmentMap, byMethod, commissionTotals, filterEntries, filterInstallments, filterPeriods,
  formatRate, isPaidStatus, sellerRows, searchCommissionEntries, type CommissionFilters,
} from "@/lib/sales/crCommissionView";
import { useCanManageCommissions, useCrCommissions, type CommissionAction, type CommissionPeriodRow, type CommissionStatus } from "@/hooks/useCrCommissions";
import { buildCsv, downloadCsv } from "@/lib/cs/checkinsExport";
import { IndicatorCard, SectionHeader } from "@/components/sales/subscriptions/PortfolioParts";
import { CommissionRecipientsDialog } from "./CommissionRecipientsDialog";
import { CommissionCheckDialog } from "./CommissionCheckDialog";
import { CommissionBaseDialog } from "./CommissionBaseDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const dayBR = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : "—");
const monthShort = (month: string) => `${monthLabel(month)}/${month.slice(2, 4)}`;
const STATUS_TONE: Record<CommissionStatus, string> = {
  arquivado: "border-transparent bg-muted text-muted-foreground",
  em_apuracao: "border-border bg-transparent text-foreground",
  aprovada: "border-transparent bg-primary/15 text-foreground",
  paga: "border-transparent bg-success/15 text-success",
  conciliada: "border-success/40 bg-transparent text-success",
};
const StatusBadge = ({ status }: { status: CommissionStatus }) => (
  <Badge variant="outline" className={cn("whitespace-nowrap font-medium", STATUS_TONE[status])}>{STATUS_LABEL[status]}</Badge>
);
const ACTION_TEXT: Record<CommissionAction, { title: string; confirm: string; done: string }> = {
  approve: { title: "Aprovar a comissão", confirm: "Aprovar", done: "Comissão aprovada." },
  unapprove: { title: "Desfazer a aprovação", confirm: "Desfazer aprovação", done: "Aprovação desfeita." },
  pay: { title: "Marcar a comissão como paga", confirm: "Marcar como paga", done: "Comissão marcada como paga." },
  reconcile: { title: "Conciliar o pagamento", confirm: "Conciliar", done: "Pagamento conciliado." },
};

const tierText = (tiers: typeof CR_COMMISSION_TIERS) => tiers.map(t => `${t.from}${t.to === null ? " ou mais" : ` a ${t.to}`} = ${t.rate}%`).join(" · ");

/** Barra de quanto falta para a próxima faixa de comissão. */
function TierProgress({ active, rate, external }: { active: number; rate: number; external?: boolean }) {
  const next = nextCommissionTier(active, external);
  const goal = next ? active + next.missing : active;
  return (
    <div className="min-w-[9rem]">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold tabular-nums text-foreground">{formatRate(rate)}</span>
        <span className="text-muted-foreground">{next ? `faltam ${next.missing} para ${formatRate(next.rate)}` : "faixa máxima"}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={active} aria-label="Progresso para a próxima faixa">
        <div className="h-full rounded-full bg-primary" style={{ width: `${goal ? Math.min(100, Math.max(4, (active / goal) * 100)) : 100}%` }} />
      </div>
    </div>
  );
}

export function CommissionTab({ portfolio, today, onOpenDeal, onReadPay }: {
  portfolio?: PayPortfolio; today: string; onOpenDeal: (dealId: string) => void;
  /** Consulta o RykaPay agora (a mesma leitura do botão Atualizar da página). */
  onReadPay: () => Promise<{ data?: PayPortfolio; isError: boolean; error: unknown }>;
}) {
  const [params, setParams] = useSearchParams();
  const manage = useCanManageCommissions();
  const canManage = manage.data === true;
  const commissions = useCrCommissions({ enabled: !manage.isLoading, canManage, portfolioAt: portfolio?.generatedAt, portfolioPartial: portfolio?.partial });
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [baseEntryId, setBaseEntryId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ period: CommissionPeriodRow; action: CommissionAction } | null>(null);
  const [note, setNote] = useState("");
  const [shown, setShown] = useState(40);
  const [search, setSearch] = useState("");
  const [listRecipient, setListRecipient] = useState("todos");
  const [listMethod, setListMethod] = useState("todas");
  const [listStatus, setListStatus] = useState("todas");

  const currentMonth = today.slice(0, 7);
  const months = useMemo(() => {
    const list: string[] = [];
    for (let m = currentMonth; m >= CR_COMMISSION_START; m = addMonths(m, -1)) list.push(m);
    return list;
  }, [currentMonth]);
  // A apuração em foco é o último mês fechado; antes dele existir, o mês em andamento.
  const defaultMonth = months[1] ?? months[0] ?? currentMonth;
  const filters: CommissionFilters = {
    month: params.get("mes") ?? defaultMonth,
    recipient: params.get("vendedor") ?? "todos",
    type: (params.get("tipo") as CommissionFilters["type"]) ?? "todos",
    method: (params.get("forma") as CommissionFilters["method"]) ?? "todas",
    status: (params.get("situacao") as CommissionFilters["status"]) ?? "todas",
  };
  const setFilter = (name: string, value: string, fallback: string) => {
    setShown(40);
    setParams(prev => { const next = new URLSearchParams(prev); if (value === fallback) next.delete(name); else next.set(name, value); return next; }, { replace: true });
  };

  const periods = useMemo(() => filterPeriods(commissions.periods, filters), [commissions.periods, filters.month, filters.recipient, filters.type, filters.status]);
  const entries = useMemo(() => filterEntries(commissions.entries, commissions.periods, filters), [commissions.entries, commissions.periods, filters.month, filters.recipient, filters.type, filters.method, filters.status]);
  const listEntries = useMemo(() => searchCommissionEntries(entries, search).filter(e =>
    (listRecipient === "todos" || e.recipient_key === listRecipient)
    && (listMethod === "todas" || e.payment_method === listMethod)
    && (listStatus === "todas" || e.status === listStatus)
  ), [entries, search, listRecipient, listMethod, listStatus]);
  // Correções de valor por lançamento, da mais recente para a mais antiga.
  const adjustmentsByCharge = useMemo(() => {
    const map = new Map<string, typeof commissions.adjustments>();
    for (const a of commissions.adjustments) map.set(a.charge_key, [...(map.get(a.charge_key) ?? []), a]);
    return map;
  }, [commissions.adjustments]);
  const baseEntry = baseEntryId ? entries.find(e => e.id === baseEntryId) ?? null : null;
  const baseEditable = Boolean(baseEntry && commissions.canAdjust && baseEntry.kind !== "estorno" && baseEntry.status === "em_apuracao");
  const listFilterCount = Number(listRecipient !== "todos") + Number(listMethod !== "todas") + Number(listStatus !== "todas");
  // Com filtro de forma de pagamento, os totais seguem os lançamentos; sem ele, a apuração fechada de cada mês.
  const totals = useMemo(() => {
    if (filters.method === "todas") return commissionTotals(periods);
    const sum = (rows: typeof entries) => rows.reduce((s, e) => s + e.commission_cents, 0);
    return {
      commissionCents: sum(entries), baseCents: entries.reduce((s, e) => s + e.base_cents, 0),
      toPayCents: sum(entries.filter(e => !isPaidStatus(e.status))), paidCents: sum(entries.filter(e => isPaidStatus(e.status))),
    };
  }, [periods, entries, filters.method]);
  const sellers = useMemo(() => sellerRows(periods), [periods]);
  const activeClinics = sellers.reduce((s, r) => s + r.latest.active_clinics, 0);
  const methods = useMemo(() => byMethod(entries), [entries]);
  const recipients = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of commissions.periods) if (p.month >= CR_COMMISSION_START) map.set(p.recipient_key, p.recipient_name);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [commissions.periods]);
  const series = useMemo(() => [...months].reverse().map(month => ({
    month,
    cents: commissions.periods.filter(p => p.month === month && (filters.recipient === "todos" || p.recipient_key === filters.recipient)
      && (filters.type === "todos" || (filters.type === "externo") === p.is_external)).reduce((s, p) => s + p.commission_cents, 0),
  })), [months, commissions.periods, filters.recipient, filters.type]);
  const seriesMax = Math.max(...series.map(s => s.cents), 0);
  const archived = useMemo(() => commissions.periods.filter(p => p.month < CR_COMMISSION_START), [commissions.periods]);
  const oneMonth = filters.month !== "todos";
  const periodLabel = oneMonth ? monthLongLabel(filters.month) : "todo o período";

  // Reutiliza a última leitura guardada da carteira enquanto o RykaPay atualiza em segundo plano.
  const installments = useMemo(() => {
    if (!checkOpen || !portfolio) return [];
    const all = listInstallments({ portfolio, today, assignments: assignmentMap(commissions.assignments, commissions.sellers) });
    return filterInstallments(all, filters, currentMonth);
  }, [checkOpen, portfolio, today, commissions.assignments, commissions.sellers, filters.month, filters.recipient, filters.type, currentMonth]);
  const runCheck = () => { setCheckOpen(true); commissions.check.mutate(onReadPay); };

  const runAction = async () => {
    if (!pending) return;
    try {
      await commissions.setStatus.mutateAsync({ periodId: pending.period.id, action: pending.action, note: note.trim() || undefined });
      toast.success(ACTION_TEXT[pending.action].done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null); setNote("");
    }
  };
  const exportSheet = () => {
    const rows = entries.map(e => [
      monthShort(e.competence_month), dayBR(e.paid_on), e.clinic_name, e.recipient_name, e.is_external ? "Externo" : "Interno",
      e.kind === "estorno" ? "Estorno" : COMMISSION_METHOD_LABEL[e.payment_method], (e.base_cents / 100).toFixed(2).replace(".", ","),
      String(e.rate_percent).replace(".", ","), (e.commission_cents / 100).toFixed(2).replace(".", ","), STATUS_LABEL[e.status],
    ]);
    downloadCsv(`comissoes-cr-${oneMonth ? filters.month : "periodo"}.csv`, buildCsv(["Competência", "Pago em", "Clínica", "Vendedor", "Tipo", "Forma de pagamento", "Base (R$)", "Taxa (%)", "Comissão (R$)", "Situação"], rows));
  };

  if (manage.isLoading || commissions.isLoading) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-10 w-full max-w-xl" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  if (commissions.isError) return <Card><CardContent className="p-6 text-sm text-muted-foreground">Não foi possível carregar as comissões. Atualize a página em instantes.</CardContent></Card>;

  const actionsFor = (p: CommissionPeriodRow) => {
    if (!canManage) return null;
    const ask = (action: CommissionAction) => () => { setNote(""); setPending({ period: p, action }); };
    if (p.status === "em_apuracao") return <Button size="sm" className="h-8" onClick={ask("approve")} disabled={p.commission_cents === 0}>Aprovar</Button>;
    if (p.status === "aprovada") return <><Button size="sm" className="h-8" onClick={ask("pay")}>Marcar como paga</Button><Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={ask("unapprove")}>Desfazer</Button></>;
    if (p.status === "paga") return <Button size="sm" variant="outline" className="h-8" onClick={ask("reconcile")}>Conciliar</Button>;
    return null;
  };

  return (
    <div className="space-y-4" data-testid="commission-tab">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.month} onValueChange={v => setFilter("mes", v, defaultMonth)}>
          <SelectTrigger className="h-11 w-48 sm:h-9" aria-label="Período"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todo o período</SelectItem>
            {months.map(m => <SelectItem key={m} value={m}>{monthLongLabel(m).replace(/^./, c => c.toUpperCase())}</SelectItem>)}
          </SelectContent>
        </Select>
        {canManage && <Select value={filters.recipient} onValueChange={v => setFilter("vendedor", v, "todos")}>
          <SelectTrigger className="h-11 w-48 sm:h-9" aria-label="Vendedor"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os vendedores</SelectItem>
            {recipients.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}
          </SelectContent>
        </Select>}
        {canManage && <Select value={filters.type} onValueChange={v => setFilter("tipo", v, "todos")}>
          <SelectTrigger className="h-11 w-44 sm:h-9" aria-label="Interno ou externo"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Internos e externos</SelectItem>
            <SelectItem value="interno">Só internos</SelectItem>
            <SelectItem value="externo">Só externos</SelectItem>
          </SelectContent>
        </Select>}
        <Select value={filters.method} onValueChange={v => setFilter("forma", v, "todas")}>
          <SelectTrigger className="h-11 w-48 sm:h-9" aria-label="Forma de pagamento"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as formas</SelectItem>
            {COMMISSION_METHODS.map(m => <SelectItem key={m} value={m}>{COMMISSION_METHOD_LABEL[m]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.status} onValueChange={v => setFilter("situacao", v, "todas")}>
          <SelectTrigger className="h-11 w-44 sm:h-9" aria-label="Situação"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as situações</SelectItem>
            {STATUS_ORDER.map(s => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {commissions.isSyncing && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Atualizando apuração</span>}
          {canManage && <Button size="sm" className="h-11 sm:h-9" onClick={runCheck} disabled={commissions.check.isPending}>
            {commissions.check.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />} Apurar
          </Button>}
          {canManage && <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => setRecipientsOpen(true)}><Users className="h-4 w-4" strokeWidth={1.5} /> Recebedores</Button>}
          <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={exportSheet} disabled={!entries.length}><Download className="h-4 w-4" strokeWidth={1.5} /> Exportar</Button>
        </div>
      </div>

      {!canManage && <p className="text-sm text-muted-foreground">Você vê aqui a sua própria comissão. A apuração completa fica com a gestão.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <IndicatorCard label="Comissão" value={<span className="whitespace-nowrap text-2xl">{formatBRL(totals.commissionCents)}</span>} description={`Apurada em ${periodLabel}`} icon={CircleDollarSign} />
        <IndicatorCard label="A pagar" value={<span className="whitespace-nowrap text-2xl">{formatBRL(totals.toPayCents)}</span>} description="Em apuração ou aprovada" icon={Hourglass} />
        <IndicatorCard label="Paga" value={<span className="whitespace-nowrap text-2xl text-success">{formatBRL(totals.paidCents)}</span>} description="Paga ou conciliada" icon={BadgeCheck} />
        <IndicatorCard label="Base recebida" value={<span className="whitespace-nowrap text-2xl">{formatBRL(totals.baseCents)}</span>} description={`${activeClinics} clínicas ativas ${oneMonth ? "no fim do mês" : "no mês mais recente"}`} icon={Wallet} />
      </div>

      <SectionHeader icon={Users} title="Por vendedor" />
      <Card>
        <CardContent className="p-0">
          {sellers.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">Nenhuma comissão neste filtro.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Vendedor</th>
                    <th className="px-3 py-3 text-right font-medium">Ativas</th>
                    <th className="px-3 py-3 font-medium">Faixa</th>
                    <th className="px-3 py-3 text-right font-medium">Base</th>
                    <th className="px-3 py-3 text-right font-medium">Comissão</th>
                    <th className="px-3 py-3 font-medium">Situação</th>
                    {canManage && <th className="px-4 py-3 text-right font-medium">{oneMonth ? "Fechamento" : ""}</th>}
                  </tr>
                </thead>
                <tbody>
                  {sellers.map(row => {
                    const single = oneMonth ? row.periods[0] : null;
                    return (
                      <tr key={row.key} className="border-b border-border/50 last:border-0" data-testid="commission-seller-row">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{row.name}</span>
                            {row.external && <Badge variant="outline" className="border-border font-normal text-muted-foreground">Externo</Badge>}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{row.latest.active_clinics}</td>
                        <td className="px-3 py-3"><TierProgress active={row.latest.active_clinics} rate={row.latest.rate_percent} external={row.external} /></td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatBRL(row.baseCents)}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatBRL(row.commissionCents)}</td>
                        <td className="px-3 py-3">{single ? <StatusBadge status={single.status} /> : <span className="text-xs text-muted-foreground">{row.periods.length} {row.periods.length === 1 ? "mês" : "meses"}</span>}</td>
                        {canManage && <td className="px-4 py-3"><div className="flex items-center justify-end gap-1">{single ? actionsFor(single) : null}</div></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
            Faixas por clínicas ativas do vendedor: {tierText(CR_COMMISSION_TIERS)}. Vendedor externo: {tierText(CR_EXTERNAL_COMMISSION_TIERS)}. A taxa vale para tudo o que ele recebeu no mês.
            {canManage && !oneMonth && " Escolha um mês para aprovar ou pagar."}
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h3 className="text-sm font-semibold">Comissão mês a mês</h3>
            <p className="text-xs text-muted-foreground">Clique em um mês para abrir a apuração dele</p>
            {seriesMax <= 0 ? <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">Sem comissão apurada ainda.</p> : (
              <div className="mt-4 flex h-44 items-end gap-3">
                {series.map(s => (
                  <button key={s.month} type="button" onClick={() => setFilter("mes", s.month, defaultMonth)} aria-label={`${monthLongLabel(s.month)}: ${formatBRL(s.cents)}`}
                    className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="truncate text-[11px] tabular-nums text-muted-foreground">{s.cents ? formatBRL(s.cents) : ""}</span>
                    <span className={cn("w-full max-w-14 rounded-t-md transition-colors", s.month === filters.month ? "bg-primary" : "bg-foreground/25 group-hover:bg-foreground/40")} style={{ height: `${Math.max(2, (s.cents / seriesMax) * 78)}%` }} />
                    <span className={cn("text-xs", s.month === filters.month ? "font-semibold text-foreground" : "text-muted-foreground")}>{monthShort(s.month)}</span>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <h3 className="text-sm font-semibold">Por forma de pagamento</h3>
            <p className="text-xs text-muted-foreground">Pix paga a comissão inteira de uma vez; cartão e boleto, a cada pagamento recebido</p>
            {methods.length === 0 ? <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">Sem lançamentos neste filtro.</p> : (
              <ul className="mt-4 space-y-3">
                {methods.map(m => (
                  <li key={m.method} className="text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">{COMMISSION_METHOD_LABEL[m.method]}</span>
                      <span className="tabular-nums"><span className="text-xs text-muted-foreground">{formatBRL(m.baseCents)} recebidos · </span><span className="font-semibold">{formatBRL(m.commissionCents)}</span></span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(2, (m.commissionCents / Math.max(methods[0].commissionCents, 1)) * 100)}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader icon={Receipt} title={`Lançamentos (${listEntries.length}${listEntries.length !== entries.length ? ` de ${entries.length}` : ""})`} />
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={e => { setSearch(e.target.value); setShown(40); }} aria-label="Pesquisar lançamentos" placeholder="Buscar clínica ou vendedor" className="h-11 pl-9 pr-11 text-base sm:text-sm" />
            {search && <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-11 w-11" aria-label="Limpar pesquisa" onClick={() => { setSearch(""); setShown(40); }}><X className="h-4 w-4" /></Button>}
          </div>
          <Popover>
            <PopoverTrigger asChild><Button variant="outline" className="h-11 gap-2"><SlidersHorizontal className="h-4 w-4" /> Filtros{listFilterCount > 0 && <Badge variant="secondary">{listFilterCount}</Badge>}</Button></PopoverTrigger>
            <PopoverContent align="end" className="w-72 max-w-[calc(100vw-2rem)] space-y-4">
              <h3 className="text-sm font-semibold">Filtrar lançamentos</h3>
              {canManage && <div className="space-y-1.5"><span className="text-xs text-muted-foreground">Vendedor</span><Select value={listRecipient} onValueChange={v => { setListRecipient(v); setShown(40); }}><SelectTrigger className="h-11" aria-label="Vendedor dos lançamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os vendedores</SelectItem>{recipients.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent></Select></div>}
              <div className="space-y-1.5"><span className="text-xs text-muted-foreground">Forma de pagamento</span><Select value={listMethod} onValueChange={v => { setListMethod(v); setShown(40); }}><SelectTrigger className="h-11" aria-label="Forma dos lançamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todas">Todas as formas</SelectItem>{COMMISSION_METHODS.map(m => <SelectItem key={m} value={m}>{COMMISSION_METHOD_LABEL[m]}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><span className="text-xs text-muted-foreground">Situação</span><Select value={listStatus} onValueChange={v => { setListStatus(v); setShown(40); }}><SelectTrigger className="h-11" aria-label="Situação dos lançamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todas">Todas as situações</SelectItem>{STATUS_ORDER.map(s => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent></Select></div>
              <Button variant="ghost" className="h-11 w-full" disabled={listFilterCount === 0} onClick={() => { setListRecipient("todos"); setListMethod("todas"); setListStatus("todas"); setShown(40); }}>Limpar filtros</Button>
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <Card>
        <CardContent className="p-0">
          {listEntries.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum lançamento encontrado.</p> : (
            <div className="max-h-[32rem] overflow-auto">
              <table className="w-full min-w-[52rem] text-sm">
                <thead className="sticky top-0 z-10 bg-card">
                  <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Pago em</th>
                    <th className="px-3 py-3 font-medium">Clínica</th>
                    <th className="px-3 py-3 font-medium">Vendedor</th>
                    <th className="px-3 py-3 font-medium">Forma</th>
                    <th className="px-3 py-3 text-right font-medium">Base</th>
                    <th className="px-3 py-3 text-right font-medium">Taxa</th>
                    <th className="px-3 py-3 text-right font-medium">Comissão</th>
                    <th className="px-4 py-3 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {listEntries.slice(0, shown).map(e => {
                    const editable = canManage && e.deal_id && e.kind !== "estorno" && (e.status === "em_apuracao");
                    return (
                      <tr key={e.id} className="border-b border-border/50 last:border-0" data-testid="commission-entry-row">
                        <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">{dayBR(e.paid_on)}{!oneMonth && <span className="ml-1.5 text-xs">· {monthShort(e.competence_month)}</span>}</td>
                        <td className="px-3 py-2.5">
                          {e.deal_id ? <button type="button" className="text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none" onClick={() => onOpenDeal(e.deal_id as string)}>{e.clinic_name}</button> : <span className="font-medium">{e.clinic_name}</span>}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{e.recipient_name}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {e.kind === "estorno" ? <span className="text-destructive">Estorno</span> : editable ? (
                            <Select value={e.payment_method} disabled={commissions.setMethod.isPending}
                              onValueChange={v => commissions.setMethod.mutate({ dealId: e.deal_id as string, method: v as CommissionMethod }, { onSuccess: () => toast.success("Forma de pagamento corrigida."), onError: err => toast.error((err as Error).message) })}>
                              <SelectTrigger className="-ml-2 inline-flex h-8 w-auto gap-1 border-transparent bg-transparent px-2 shadow-none hover:border-border [&>span]:line-clamp-none" aria-label={`Forma de pagamento de ${e.clinic_name}`}><SelectValue /></SelectTrigger>
                              <SelectContent>{COMMISSION_METHODS.map(m => <SelectItem key={m} value={m}>{COMMISSION_METHOD_LABEL[m]}</SelectItem>)}</SelectContent>
                            </Select>
                          ) : COMMISSION_METHOD_LABEL[e.payment_method]}
                          {e.kind === "pix_integral" && <span className="ml-1 text-xs text-muted-foreground">· venda inteira</span>}
                        </td>
                        <td className={cn("px-3 py-2.5 text-right tabular-nums", e.base_cents < 0 && "text-destructive")}>
                          {(() => {
                            const history = adjustmentsByCharge.get(e.charge_key);
                            const corrected = history?.[0]?.new_base_cents != null;
                            const canOpen = Boolean(history?.length) || (commissions.canAdjust && e.kind !== "estorno" && e.status === "em_apuracao");
                            if (!canOpen) return formatBRL(e.base_cents);
                            return (
                              <button type="button" data-testid="commission-base-button" className="-mr-1 rounded px-1 tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label={`Valor do lançamento de ${e.clinic_name}`} title={corrected ? "Valor corrigido · ver histórico" : history?.length ? "Ver histórico do valor" : "Corrigir valor"} onClick={() => setBaseEntryId(e.id)}>
                                {formatBRL(e.base_cents)}{corrected && <span className="ml-1 text-[10px] font-medium uppercase tracking-wide text-primary">corrigido</span>}
                              </button>
                            );
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{formatRate(e.rate_percent)}</td>
                        <td className={cn("px-3 py-2.5 text-right font-semibold tabular-nums", e.commission_cents < 0 && "text-destructive")}>{formatBRL(e.commission_cents)}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={e.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {listEntries.length > shown && (
            <div className="border-t p-2 text-center"><Button variant="ghost" size="sm" onClick={() => setShown(n => n + 80)}>Mostrar mais ({listEntries.length - shown})</Button></div>
          )}
        </CardContent>
      </Card>

      {archived.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Archive className="h-4 w-4" strokeWidth={1.5} /> Histórico arquivado · antes de {monthLongLabel(CR_COMMISSION_START)}
            <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" strokeWidth={1.5} />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] text-sm">
                    <thead><tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Mês</th><th className="px-3 py-3 font-medium">Vendedor</th><th className="px-3 py-3 text-right font-medium">Ativas</th>
                      <th className="px-3 py-3 text-right font-medium">Taxa</th><th className="px-3 py-3 text-right font-medium">Base</th><th className="px-4 py-3 text-right font-medium">Comissão</th>
                    </tr></thead>
                    <tbody>
                      {archived.map(p => (
                        <tr key={p.id} className="border-b border-border/50 text-muted-foreground last:border-0">
                          <td className="px-4 py-2.5">{monthShort(p.month)}</td><td className="px-3 py-2.5">{p.recipient_name}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{p.active_clinics}</td><td className="px-3 py-2.5 text-right tabular-nums">{formatRate(p.rate_percent)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{formatBRL(p.base_cents)}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatBRL(p.commission_cents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Só para consulta: estes meses não entram nos valores a pagar.</p>
              </CardContent>
            </Card>
          </CollapsibleContent>
        </Collapsible>
      )}

      <AlertDialog open={Boolean(pending)} onOpenChange={open => { if (!open) { setPending(null); setNote(""); } }}>
        <AlertDialogContent>
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{ACTION_TEXT[pending.action].title}</AlertDialogTitle>
                <AlertDialogDescription>
                  {pending.period.recipient_name} · {monthLongLabel(pending.period.month)} · <span className="font-semibold text-foreground">{formatBRL(pending.period.commission_cents)}</span> ({formatRate(pending.period.rate_percent)} sobre {formatBRL(pending.period.base_cents)}).
                  {pending.action === "approve" && " Depois de aprovada, a taxa e os valores deste mês ficam congelados."}
                  {pending.action === "approve" && pending.period.month >= currentMonth && " O mês ainda não terminou: pagamentos que chegarem depois entram no mês seguinte."}
                  {pending.action === "unapprove" && " O mês volta para apuração e é recalculado com a leitura mais recente."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={2} placeholder="Observação (opcional)" aria-label="Observação" />
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={e => { e.preventDefault(); void runAction(); }} disabled={commissions.setStatus.isPending}>
                  {commissions.setStatus.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4" strokeWidth={1.5} />} {ACTION_TEXT[pending.action].confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <CommissionBaseDialog
        entry={baseEntry}
        history={baseEntry ? adjustmentsByCharge.get(baseEntry.charge_key) ?? [] : []}
        canEdit={baseEditable}
        lockedReason={!baseEntry || baseEditable ? undefined : !commissions.canAdjust ? "Só administradores corrigem o valor de um lançamento." : "Este mês já foi fechado ou está arquivado: o valor não pode mais ser alterado."}
        pending={commissions.adjustBase.isPending}
        onClose={() => setBaseEntryId(null)}
        onSave={input => baseEntry && commissions.adjustBase.mutate({ entryId: baseEntry.id, ...input }, {
          onSuccess: () => { toast.success(input.baseCents === null ? "Valor do RykaPay restaurado." : "Valor do lançamento corrigido."); setBaseEntryId(null); },
          onError: err => toast.error((err as Error).message),
        })}
      />
      {canManage && (
        <CommissionCheckDialog open={checkOpen} onOpenChange={setCheckOpen} rows={installments} periodLabel={periodLabel} today={today}
          hasCachedData={Boolean(portfolio)}
          running={commissions.check.isPending} error={commissions.check.isError ? (commissions.check.error as Error).message : null}
          partial={commissions.check.data?.partial === true} onRetry={runCheck} onOpenDeal={onOpenDeal} />
      )}
      {canManage && (
        <CommissionRecipientsDialog open={recipientsOpen} onOpenChange={setRecipientsOpen} clinics={portfolio?.clinics ?? []}
          sellers={commissions.sellers} assignments={commissions.assignments} saveSeller={commissions.saveSeller} assign={commissions.assign} />
      )}
    </div>
  );
}
