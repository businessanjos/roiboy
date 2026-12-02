import { useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Target, Trophy } from "lucide-react";
import { format, getDaysInMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useClientClinicGoalHistory } from "@/hooks/useCsClinicGoals";
import { buildClinicGoalYear, clinicGoalMissingPercent, clinicGoalProgress, summarizeClinicGoalYear, type ClinicGoalMonth, type ClinicRykaAccess } from "@/lib/cs/clinicGoalMetrics";
import { cn } from "@/lib/utils";
import { ClinicRevenueEditor } from "./ClinicRevenueEditor";
import { ClinicGoalEditor } from "./ClinicGoalEditor";
import { formatLastAccess, inUseByActivity, usesClinicRyka } from "@/lib/ryka/clinicUsage";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const compact = (value: number) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const percent = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 1 : 0 })}%`;
const monthDate = (month: string) => new Date(`${month}-01T12:00:00`);
const shortMonth = (month: string) => format(monthDate(month), "MMM", { locale: ptBR }).replace(".", "");
const longMonth = (month: string) => format(monthDate(month), "MMMM 'de' yyyy", { locale: ptBR });

type Tone = "reached" | "near" | "open" | "none";
function toneOf(item: Pick<ClinicGoalMonth, "revenue" | "goal">): Tone {
  const progress = clinicGoalProgress(item.revenue, item.goal);
  if (progress.percent === null) return item.revenue ? "open" : "none";
  return progress.reached ? "reached" : (clinicGoalMissingPercent(progress) ?? 100) <= 10 ? "near" : "open";
}
const BAR: Record<Tone, string> = { reached: "bg-success", near: "bg-primary", open: "bg-foreground/55", none: "bg-muted-foreground/30" };
const BADGE: Record<Tone, string> = { reached: "bg-success/15 text-success", near: "bg-primary/15 text-foreground", open: "bg-muted text-foreground", none: "bg-muted text-muted-foreground" };
const ACCESS: Record<ClinicRykaAccess, { label: string; cls: string; dot: string }> = {
  active: { label: "Ativo", cls: "text-success", dot: "bg-success" },
  inactive: { label: "Inativo", cls: "text-destructive", dot: "bg-destructive" },
  unknown: { label: "Situação não informada", cls: "text-muted-foreground", dot: "bg-muted-foreground/50" },
  none: { label: "Sem acesso", cls: "text-muted-foreground", dot: "bg-muted-foreground/50" },
};

function UnitBar({ name, item }: { name: string; item: Pick<ClinicGoalMonth, "revenue" | "goal"> }) {
  const progress = clinicGoalProgress(item.revenue, item.goal);
  const tone = toneOf(item);
  return <li className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_3.5rem]">
    <span className="truncate text-xs font-medium">{name}</span>
    <div className="min-w-0">
      <p className="flex justify-between gap-2 text-xs tabular-nums text-muted-foreground"><span><span className="font-medium text-foreground">{item.revenue !== null ? brl(item.revenue) : "—"}</span>{item.goal ? ` de ${brl(item.goal)}` : " · Sem meta"}</span></p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", BAR[tone])} style={{ width: `${Math.min(100, progress.percent ?? 0)}%` }} /></div>
    </div>
    <span className="hidden text-right text-xs font-semibold tabular-nums sm:block">{progress.percent === null ? "—" : percent(progress.percent)}</span>
  </li>;
}

/** Meta do mês em destaque, resumo do ano e os 12 meses da cliente, com a situação dela no Clínica Ryka. */
export function ClientClinicGoalsCard({ clientId, clientName = "cliente", onRevenueSaved }: { clientId: string; clientName?: string; onRevenueSaved?: () => void }) {
  const query = useClientClinicGoalHistory(clientId);
  const today = new Date();
  const currentYear = today.getFullYear();
  const thisMonth = format(today, "yyyy-MM");
  const [month, setMonth] = useState(thisMonth);
  const year = Number(month.slice(0, 4));
  const rows = query.data?.rows ?? [];
  const firstYear = Math.min(currentYear, ...rows.map(row => Number(row.period_month.slice(0, 4))), ...(query.data?.manual ?? []).map(row => Number(String(row.month).slice(0, 4))).filter(Boolean), ...(query.data?.goals ?? []).map(row => Number(row.month.slice(0, 4))));
  const months = buildClinicGoalYear(rows, year, query.data?.manual, query.data?.goals);
  const selected = months[Number(month.slice(5)) - 1];
  const access = ACCESS[query.data?.access.status ?? "none"];
  const lastLogin = query.data?.access.lastLoginAt;
  const activeAt = query.data?.access.activeAt ?? null;
  // A meta só é definida pela equipe para quem não usa o Clínica Ryka (sem acesso nem movimentação há mais de 1 mês, ou nunca entrou).
  const canEditGoal = !!query.data && !usesClinicRyka({ hasAccess: query.data.hasAccess, lastLoginAt: lastLogin ?? null, activeAt });
  const activeNote = !!query.data?.hasAccess && inUseByActivity({ lastLoginAt: lastLogin ?? null, activeAt });
  const summary = summarizeClinicGoalYear(months);
  const scale = Math.max(1, ...months.map(item => Math.max(item.revenue ?? 0, item.goal ?? 0)));
  const progress = clinicGoalProgress(selected.revenue, selected.goal);
  const tone = toneOf(selected);
  const hasGoal = selected.goal !== null && selected.goal > 0;
  const daysLeft = month === thisMonth ? getDaysInMonth(today) - today.getDate() + 1 : 0;
  const changeYear = (delta: number) => setMonth(`${year + delta}-${month.slice(5)}`);
  const editor = (className: string) => <ClinicRevenueEditor clientId={clientId} clientName={clientName} month={month} value={selected} className={className} onSaved={onRevenueSaved} />;
  const status = tone === "reached" ? "Meta batida" : tone === "near" ? "Quase lá" : month === thisMonth ? "Em andamento" : month > thisMonth ? "Mês futuro" : hasGoal ? "Não bateu" : null;
  const stat = "rounded-lg border bg-background/60 px-3 py-2.5";

  return <Card aria-label="Metas e faturamento da clínica">
    <CardContent className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10"><Target className="h-4 w-4 text-primary" /></span>
          <div className="min-w-0"><h3 className="text-base font-semibold">Metas & faturamento</h3><p className="text-xs text-muted-foreground">Meta e realizado do Clínica Ryka; o faturamento pode ser ajustado pela equipe</p></div>
        </div>
        {query.data && <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>Clínica Ryka</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", access.cls)}><span className={cn("h-2 w-2 rounded-full", access.dot)} />{access.label}</span>
          {lastLogin && <span>Último acesso {formatLastAccess(lastLogin)}</span>}
          {activeNote && <span>· Agenda ou leads movimentados nos últimos 30 dias</span>}
        </p>}
      </header>

      {query.isLoading ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando metas…</p> : query.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar as metas. <button type="button" className="underline" onClick={() => void query.refetch()}>Tentar de novo</button></p> : <>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <section aria-label={`Meta de ${longMonth(month)}`} className={cn("rounded-xl border p-4 sm:p-5", tone === "reached" ? "border-success/40 bg-success/5" : tone === "near" ? "border-primary/40 bg-primary/5" : "bg-muted/30")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{longMonth(month)}</p>
              {status && <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium", BADGE[tone])}>{tone === "reached" && <Trophy className="h-3 w-3" />}{status}</span>}
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              <p className="min-w-0 text-sm tabular-nums text-muted-foreground">
                {editor(selected.revenue !== null ? "text-3xl tracking-tight" : "text-sm")}
                <span className="ml-1.5">{hasGoal ? selected.revenue !== null ? "de " : "· Meta " : "· "}{canEditGoal ? <ClinicGoalEditor clientId={clientId} clientName={clientName} month={month} value={selected} className="text-sm font-normal" /> : hasGoal ? brl(selected.goal as number) : "Sem meta"}</span>
              </p>
              {progress.percent !== null && <p className={cn("text-3xl font-semibold tabular-nums tracking-tight", tone === "reached" ? "text-success" : "text-foreground")}>{percent(progress.percent)}</p>}
            </div>
            <div role="progressbar" aria-label="Progresso da meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, progress.percent ?? 0))} className="mt-3 h-3 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", BAR[tone])} style={{ width: `${Math.min(100, progress.percent ?? 0)}%` }} />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
              {progress.percent !== null && <span className={cn(progress.reached && "font-medium text-success")}>{progress.reached ? progress.exceeded ? `Superou a meta em ${brl(progress.exceeded)}` : "Meta batida" : `Faltam ${brl(progress.remaining ?? 0)}`}</span>}
              {progress.percent !== null && !progress.reached && daysLeft > 0 && <span>· {brl((progress.remaining ?? 0) / daysLeft)} por dia nos {daysLeft} {daysLeft === 1 ? "dia que resta" : "dias que restam"}</span>}
              {!selected.hasData && <span>Sem faturamento nem meta registrados neste mês.</span>}
              {selected.adjusted && <span>· Valor informado pela equipe{selected.rykaRevenue !== null ? ` (Clínica Ryka informou ${brl(selected.rykaRevenue)})` : ""}</span>}
            </p>
            {selected.units.length > 1 && <ul className="mt-4 space-y-2.5 border-t pt-3">{selected.units.map(unit => <UnitBar key={unit.id} name={unit.name} item={unit} />)}</ul>}
          </section>

          <dl aria-label={`Resumo de ${year}`} className="grid grid-cols-2 gap-2">
            <div className={stat}><dt className="text-xs text-muted-foreground">Faturamento em {year}</dt><dd className="truncate text-lg font-semibold tabular-nums">{summary.months ? brl(summary.total) : "—"}</dd><dd className="text-[11px] text-muted-foreground">{summary.months} {summary.months === 1 ? "mês registrado" : "meses registrados"}</dd></div>
            <div className={stat}><dt className="text-xs text-muted-foreground">Metas batidas</dt><dd className="flex items-center gap-1.5 text-lg font-semibold tabular-nums"><Trophy className={cn("h-4 w-4", summary.reached ? "text-success" : "text-muted-foreground/50")} />{summary.reached}<span className="text-sm font-normal text-muted-foreground">de {summary.withGoal}</span></dd><dd className="text-[11px] text-muted-foreground">{summary.withGoal === 1 ? "mês com meta" : "meses com meta"}</dd></div>
            <div className={stat}><dt className="text-xs text-muted-foreground">Média mensal</dt><dd className="truncate text-lg font-semibold tabular-nums">{summary.average !== null ? brl(summary.average) : "—"}</dd><dd className="text-[11px] text-muted-foreground">nos meses registrados</dd></div>
            <div className={stat}><dt className="text-xs text-muted-foreground">Melhor mês</dt><dd className="truncate text-lg font-semibold tabular-nums">{summary.best ? brl(summary.best.revenue) : "—"}</dd><dd className="text-[11px] text-muted-foreground first-letter:uppercase">{summary.best ? longMonth(summary.best.month) : "sem registro"}</dd></div>
          </dl>
        </div>

        <section aria-label="Meses do ano">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" aria-label="Ano anterior" disabled={year <= firstYear} onClick={() => changeYear(-1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="w-12 text-center text-sm font-semibold tabular-nums">{year}</span>
              <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" aria-label="Próximo ano" disabled={year >= currentYear} onClick={() => changeYear(1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-muted-foreground/60 bg-muted" />Meta</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-foreground/55" />Faturamento</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Faltam até 10%</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-success" />Meta batida</span>
            </p>
          </div>
          <div role="group" aria-label="Mês" className="grid grid-cols-12 gap-1 rounded-xl border bg-muted/20 p-1.5 sm:gap-1.5 sm:p-2">
            {months.map(item => {
              const itemTone = toneOf(item);
              const itemProgress = clinicGoalProgress(item.revenue, item.goal);
              const goalHeight = (item.goal ?? 0) / scale * 100;
              const revenueHeight = (item.revenue ?? 0) / scale * 100;
              const active = item.month === month;
              return <button key={item.month} type="button" aria-pressed={active} aria-label={`${shortMonth(item.month)}`} title={`${longMonth(item.month)}${item.revenue !== null ? ` · ${brl(item.revenue)}` : ""}${item.goal ? ` · meta ${brl(item.goal)}` : ""}`} onClick={() => setMonth(item.month)} className={cn("group flex min-w-0 flex-col items-stretch rounded-lg px-0.5 pb-1.5 pt-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-1.5", active ? "bg-card shadow-sm ring-1 ring-primary" : "hover:bg-card/70")}>
                <span className="hidden h-4 truncate text-center text-[10px] font-medium tabular-nums text-foreground sm:block">{item.revenue !== null ? compact(item.revenue) : ""}</span>
                <span className="relative mt-1 block h-36 sm:h-40">
                  {goalHeight > 0 && <span className="absolute inset-x-0 bottom-0 rounded-t-md border border-b-0 border-dashed border-muted-foreground/40 bg-muted/70" style={{ height: `${goalHeight}%` }} />}
                  {item.revenue !== null && <span className={cn("absolute inset-x-[18%] bottom-0 min-h-[3px] rounded-t-md", BAR[itemTone])} style={{ height: `${revenueHeight}%` }} />}
                  {!item.hasData && <span className="absolute inset-x-[30%] bottom-0 h-px bg-muted-foreground/30" />}
                </span>
                <span className={cn("mt-1.5 text-center text-[11px] capitalize", active ? "font-semibold text-foreground" : "text-muted-foreground")}>{shortMonth(item.month)}</span>
                <span className={cn("h-3.5 text-center text-[10px] tabular-nums", itemTone === "reached" ? "font-semibold text-success" : "text-muted-foreground")}>{itemProgress.percent !== null ? percent(itemProgress.percent) : ""}</span>
              </button>;
            })}
          </div>
        </section>
      </>}
    </CardContent>
  </Card>;
}
