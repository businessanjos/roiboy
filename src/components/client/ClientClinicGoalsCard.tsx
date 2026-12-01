import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Loader2, Target } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useClientClinicGoalHistory } from "@/hooks/useCsClinicGoals";
import { buildClinicGoalYear, clinicGoalMissingPercent, clinicGoalProgress, type ClinicGoalMonth, type ClinicRykaAccess } from "@/lib/cs/clinicGoalMetrics";
import { cn } from "@/lib/utils";
import { ClinicRevenueEditor } from "./ClinicRevenueEditor";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const monthDate = (month: string) => new Date(`${month}-01T12:00:00`);
const shortMonth = (month: string) => format(monthDate(month), "MMM", { locale: ptBR }).replace(".", "");
const longMonth = (month: string) => format(monthDate(month), "MMMM 'de' yyyy", { locale: ptBR });

type Tone = "reached" | "near" | "open" | "none";
function toneOf(item: ClinicGoalMonth): Tone {
  const progress = clinicGoalProgress(item.revenue, item.goal);
  if (progress.percent === null) return item.revenue ? "open" : "none";
  return progress.reached ? "reached" : (clinicGoalMissingPercent(progress) ?? 100) <= 10 ? "near" : "open";
}
const FILL: Record<Tone, string> = { reached: "hsl(var(--success))", near: "hsl(var(--primary))", open: "hsl(var(--muted-foreground) / 0.5)", none: "hsl(var(--muted))" };
const DOT: Record<Tone, string> = { reached: "bg-success", near: "bg-primary", open: "bg-muted-foreground/60", none: "bg-transparent" };
const ACCESS: Record<ClinicRykaAccess, { label: string; cls: string; dot: string }> = {
  active: { label: "Ativo", cls: "text-success", dot: "bg-success" },
  inactive: { label: "Inativo", cls: "text-destructive", dot: "bg-destructive" },
  unknown: { label: "Situação não informada", cls: "text-muted-foreground", dot: "bg-muted-foreground/50" },
  none: { label: "Sem acesso", cls: "text-muted-foreground", dot: "bg-muted-foreground/50" },
};

function MonthBar({ item, compact, editor }: { item: Pick<ClinicGoalMonth, "revenue" | "goal">; compact?: boolean; editor?: ReactNode }) {
  const progress = clinicGoalProgress(item.revenue, item.goal);
  const hasGoal = item.goal !== null && item.goal > 0;
  const missing = clinicGoalMissingPercent(progress);
  const tone = progress.reached ? "reached" : missing !== null && missing <= 10 ? "near" : "open";
  return <div className="flex min-w-0 items-center gap-3">
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs tabular-nums text-muted-foreground">
        <p className="min-w-0">
          {editor ?? (item.revenue !== null && <span className={cn("font-semibold text-foreground", compact ? "text-sm" : "text-xl")}>{brl(item.revenue)}</span>)}
          {hasGoal ? `${item.revenue !== null ? " de " : editor ? " · Meta " : "Meta "}${brl(item.goal as number)}` : item.revenue !== null || editor ? " · Sem meta cadastrada" : "Sem meta cadastrada"}
        </p>
        {progress.percent !== null && <span className={cn(progress.reached && "font-medium text-success")}>{progress.reached ? progress.exceeded ? `Superou em ${brl(progress.exceeded)}` : "Meta batida" : `Faltam ${brl(progress.remaining ?? 0)}`}</span>}
      </div>
      <div role="progressbar" aria-label="Progresso da meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, progress.percent ?? 0))} className={cn("mt-1.5 overflow-hidden rounded-full bg-muted", compact ? "h-2" : "h-3")}>
        <div className={cn("h-full rounded-full", tone === "reached" ? "bg-success" : tone === "near" ? "bg-primary" : "bg-muted-foreground/45")} style={{ width: `${Math.min(100, progress.percent ?? 0)}%` }} />
      </div>
    </div>
    <span className={cn("w-[4.25rem] shrink-0 rounded-full py-1 text-center text-xs font-semibold tabular-nums", progress.percent === null ? "font-normal text-muted-foreground" : tone === "reached" ? "bg-success/15 text-success" : tone === "near" ? "bg-primary/15 text-foreground" : "bg-muted text-foreground")}>{progress.percent === null ? "—" : `${progress.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</span>
  </div>;
}

/** Meta do mês, meses do ano e gráfico anual da cliente, com a situação dela no Clínica Ryka. */
export function ClientClinicGoalsCard({ clientId, clientName = "cliente", onRevenueSaved }: { clientId: string; clientName?: string; onRevenueSaved?: () => void }) {
  const query = useClientClinicGoalHistory(clientId);
  const currentYear = new Date().getFullYear();
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const year = Number(month.slice(0, 4));
  const rows = query.data?.rows ?? [];
  const firstYear = Math.min(currentYear, ...rows.map(row => Number(row.period_month.slice(0, 4))), ...(query.data?.manual ?? []).map(row => Number(String(row.month).slice(0, 4))).filter(Boolean));
  const editor = (className: string) => <ClinicRevenueEditor clientId={clientId} clientName={clientName} month={month} value={selected} className={className} onSaved={onRevenueSaved} />;
  const months = buildClinicGoalYear(rows, year, query.data?.manual);
  const selected = months[Number(month.slice(5)) - 1];
  const access = ACCESS[query.data?.access.status ?? "none"];
  const lastLogin = query.data?.access.lastLoginAt;
  const yearHasData = months.some(item => item.hasData);
  const chart = months.map(item => ({ month: item.month, label: shortMonth(item.month), revenue: item.revenue, goal: item.goal && item.goal > 0 ? item.goal : null, tone: toneOf(item) }));
  const changeYear = (delta: number) => setMonth(`${year + delta}-${month.slice(5)}`);

  return <Card aria-label="Metas e faturamento da clínica">
    <CardContent className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10"><Target className="h-4 w-4 text-primary" /></span>
          <div className="min-w-0"><h3 className="text-base font-semibold">Metas & faturamento</h3><p className="text-xs text-muted-foreground">Meta e realizado do Clínica Ryka; o faturamento pode ser ajustado pela equipe</p></div>
        </div>
        {query.data && <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>Clínica Ryka</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", access.cls)}><span className={cn("h-2 w-2 rounded-full", access.dot)} />{access.label}</span>
          {lastLogin && <span>Último acesso {format(new Date(lastLogin), "dd/MM/yyyy")}</span>}
        </p>}
      </header>

      {query.isLoading ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando metas…</p> : query.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar as metas. <button type="button" className="underline" onClick={() => void query.refetch()}>Tentar de novo</button></p> : <>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Meta de {longMonth(month)}</p>
          {selected.hasData ? <MonthBar item={selected} editor={editor("text-xl")} /> : <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">Sem faturamento nem meta registrados neste mês.{editor("text-sm")}</p>}
          {selected.adjusted && <p className="mt-1.5 text-xs text-muted-foreground">Valor informado pela equipe{selected.rykaRevenue !== null ? ` · Clínica Ryka informou ${brl(selected.rykaRevenue)}` : ""}</p>}
          {selected.units.length > 1 && <ul className="mt-3 space-y-2 border-l pl-3">{selected.units.map(unit => <li key={unit.id} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]"><span className="truncate text-xs">{unit.name}</span><MonthBar item={unit} compact /></li>)}</ul>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" aria-label="Ano anterior" disabled={year <= firstYear} onClick={() => changeYear(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="w-12 text-center text-sm font-semibold tabular-nums">{year}</span>
            <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" aria-label="Próximo ano" disabled={year >= currentYear} onClick={() => changeYear(1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          <div role="group" aria-label="Mês" className="grid min-w-0 flex-1 basis-full grid-cols-6 gap-1 lg:basis-0 lg:grid-cols-12">
            {months.map(item => <button key={item.month} type="button" aria-pressed={item.month === month} onClick={() => setMonth(item.month)} className={cn("flex h-11 flex-col items-center justify-center gap-0.5 rounded-md border text-xs capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10", item.month === month ? "border-primary bg-primary/10 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted", !item.hasData && item.month !== month && "border-dashed")}>
              {shortMonth(item.month)}
              <span className={cn("h-1 w-4 rounded-full", DOT[toneOf(item)])} />
            </button>)}
          </div>
        </div>

        {yearHasData ? <div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} onClick={state => { const picked = state?.activeLabel && chart.find(c => c.label === state.activeLabel); if (picked) setMonth(picked.month); }}>
                <CartesianGrid vertical={false} opacity={0.3} stroke="hsl(var(--border))" />
                <XAxis dataKey="label" fontSize={10} interval={0} tickLine={false} axisLine={false} />
                <YAxis fontSize={10} width={40} tickLine={false} axisLine={false} tickFormatter={v => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(v)} />
                <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.5)" }} formatter={(value: number, name: string) => [brl(value), name === "goal" ? "Meta" : "Faturamento"]} labelFormatter={label => { const item = chart.find(c => c.label === label); return item ? longMonth(item.month) : label; }} labelStyle={{ color: "hsl(var(--foreground))" }} itemStyle={{ color: "hsl(var(--foreground))" }} contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="revenue" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} className="cursor-pointer">
                  {chart.map(item => <Cell key={item.month} fill={FILL[item.tone]} stroke={item.month === month ? "hsl(var(--foreground))" : undefined} strokeWidth={item.month === month ? 1.5 : 0} />)}
                </Bar>
                <Line dataKey="goal" stroke="transparent" activeDot={false} isAnimationActive={false} dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => cx == null || cy == null ? <g key={index} /> : <line key={index} x1={cx - 20} x2={cx + 20} y1={cy} y2={cy} stroke="hsl(var(--foreground))" strokeWidth={2} strokeLinecap="round" />} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-muted-foreground/50" />Faturamento</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-primary" />Faltam até 10%</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-success" />Meta batida</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-foreground" />Meta</span>
          </p>
        </div> : <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">Nenhum mês registrado em {year}.</p>}
      </>}
    </CardContent>
  </Card>;
}
