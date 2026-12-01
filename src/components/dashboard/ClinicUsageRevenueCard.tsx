import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { Activity } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useClinicUsageRevenueData } from "@/hooks/useClinicUsageRevenueData";
import { buildUsageRevenue, usageTrend, USAGE_LEVEL_LABEL, type UsageGroup } from "@/lib/dashboard/clinicUsageRevenue";
import type { ClinicUsageInfo, ClinicUsageLevel } from "@/lib/ryka/clinicUsage";
import { formatRevenueMonth } from "@/lib/cs/clientRevenue";
import { ClientListDialog } from "./ClientListDialog";
import { periodBounds } from "./ClientsRevenueTotalCard";

interface Props {
  accountId?: string;
  /** Clientes já recortados pelos filtros do Dashboard (produto, formação e uso). */
  clients: { id: string; full_name: string }[];
  usageById: Map<string, ClinicUsageInfo>;
  periodFilter: string;
  customRange?: DateRange;
}

const DOT: Record<ClinicUsageLevel, string> = { em_uso: "bg-success", atencao: "bg-warning", parada: "bg-danger", sem_uso: "bg-info", sem_acesso: "bg-muted-foreground/50" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Uso do Clínica Ryka × faturamento: quantas clientes há em cada situação de uso e quanto elas faturam. */
export function ClinicUsageRevenueCard({ accountId, clients, usageById, periodFilter, customRange }: Props) {
  const { data, isLoading, isError } = useClinicUsageRevenueData(accountId);
  const [listOf, setListOf] = useState<UsageGroup | null>(null);
  const bounds = periodBounds(periodFilter, customRange);

  const result = useMemo(() => data ? buildUsageRevenue({ clients, usageById, manual: data.manual, ryka: data.ryka, goalOverrides: data.goalOverrides, initialById: data.initialById, from: bounds.from, to: bounds.to, currentMonth: monthKey(new Date()) }) : null, [data, clients, usageById, bounds.from, bounds.to]);
  const trend = useMemo(() => data ? usageTrend(data.daily, new Set(clients.map(c => c.id))) : [], [data, clients]);

  const groups = result?.groups ?? [];
  const using = groups.find(g => g.level === "em_uso");
  const stopped = groups.find(g => g.level === "parada");
  const maxAvg = Math.max(0, ...groups.map(g => g.monthlyAvg ?? 0));
  const rangeLabel = result ? (result.from === result.to ? formatRevenueMonth(result.to) : `${result.from <= "2000-01" ? "início" : formatRevenueMonth(result.from)} a ${formatRevenueMonth(result.to)}`) : "";
  const stat = "rounded-xl border bg-card px-4 py-3";

  return <Card className="shadow-card">
    <CardHeader className="pb-3">
      <CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4 text-primary" />Uso do Clínica Ryka e faturamento</CardTitle>
      <CardDescription>{clients.length} cliente(s) no recorte · meses fechados de {rangeLabel || bounds.label.toLowerCase()} · valores da equipe e do Clínica Ryka</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {isLoading ? <Skeleton className="h-48 w-full" /> : isError || !result ? <p className="text-sm text-muted-foreground">Não foi possível carregar os dados de uso agora.</p> : groups.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma cliente neste recorte.</p> : <>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className={stat}>
            <dt className="text-xs text-muted-foreground">Quem usa fatura por mês, em média</dt>
            <dd className="text-xl font-semibold tabular-nums">{using?.monthlyAvg != null ? brl(using.monthlyAvg) : "—"}</dd>
            <p className="text-xs text-muted-foreground">{stopped?.monthlyAvg != null ? `Paradas há mais de 30 dias: ${brl(stopped.monthlyAvg)}` : "Sem clientes paradas com faturamento"}</p>
          </div>
          <div className={stat}>
            <dt className="text-xs text-muted-foreground">Faturamento em risco por mês</dt>
            <dd className="text-xl font-semibold tabular-nums">{brl(result.atRiskMonthly)}</dd>
            <p className="text-xs text-muted-foreground">Clientes em atenção ou paradas</p>
          </div>
          <div className={stat}>
            <dt className="text-xs text-muted-foreground">Metas batidas</dt>
            <dd className="text-xl font-semibold tabular-nums">{result.goalsSet > 0 ? `${Math.round(result.goalsHit / result.goalsSet * 100)}%` : "—"}</dd>
            <p className="text-xs text-muted-foreground">{result.goalsSet > 0 ? `${result.goalsHit} de ${result.goalsSet} metas mensais` : "Nenhuma meta cadastrada no período"}</p>
          </div>
        </dl>

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Uso</th>
                <th className="px-3 py-2 text-right font-medium">Clientes</th>
                <th className="px-3 py-2 text-right font-medium">Faturamento</th>
                <th className="px-3 py-2 text-left font-medium">Média por cliente/mês</th>
                <th className="px-3 py-2 text-right font-medium">Metas batidas</th>
                <th className="px-3 py-2 text-right font-medium">Sem faturamento</th>
                <th className="px-3 py-2 text-right font-medium">Evolução</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(group => <tr key={group.level} className="border-t">
                <td className="px-3 py-2"><span className="inline-flex items-center gap-2 font-medium"><span className={cn("h-2 w-2 rounded-full", DOT[group.level])} />{USAGE_LEVEL_LABEL[group.level]}</span></td>
                <td className="px-3 py-2 text-right"><button type="button" onClick={() => setListOf(group)} className="rounded px-1 font-semibold tabular-nums text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/55" aria-label={`Ver as ${group.clients.length} clientes: ${USAGE_LEVEL_LABEL[group.level]}`}>{group.clients.length}</button></td>
                <td className="px-3 py-2 text-right tabular-nums">{group.withRevenue > 0 ? brl(group.total) : "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-24 shrink-0 tabular-nums">{group.monthlyAvg != null ? brl(group.monthlyAvg) : "—"}</span>
                    <span className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", DOT[group.level])} style={{ width: `${maxAvg > 0 && group.monthlyAvg ? group.monthlyAvg / maxAvg * 100 : 0}%` }} /></span>
                  </div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{group.goalsSet > 0 ? <>{Math.round(group.goalsHit / group.goalsSet * 100)}% <span className="text-xs text-muted-foreground">({group.goalsHit} de {group.goalsSet})</span></> : "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{group.missing} <span className="text-xs text-muted-foreground">de {group.clients.length}</span></td>
                <td className={cn("px-3 py-2 text-right tabular-nums", group.medianGrowth != null && (group.medianGrowth >= 0 ? "text-success" : "text-danger"))}>{group.medianGrowth != null ? pct(group.medianGrowth) : "—"}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Evolução: mediana do último mês com valor sobre o faturamento inicial da cliente. Clique no número de clientes para ver quem são.</p>

        {trend.length > 1 && <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Clientes em uso por dia (acesso nos 14 dias anteriores) · desde {trend[0].label}</p>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} domain={[0, "auto"]} />
                <RTooltip formatter={(value: number) => [`${value} em uso`, ""]} labelFormatter={label => `Dia ${label}`} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" }} />
                <Area type="monotone" dataKey="using" stroke="hsl(var(--primary))" fill="hsl(var(--primary) / 0.15)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>}
      </>}
    </CardContent>
    <ClientListDialog open={!!listOf} onOpenChange={open => { if (!open) setListOf(null); }} title={listOf ? USAGE_LEVEL_LABEL[listOf.level] : ""} description="Clientes nesta situação de uso do Clínica Ryka, dentro dos filtros atuais." clients={listOf?.clients ?? []} icon={Activity} />
  </Card>;
}
