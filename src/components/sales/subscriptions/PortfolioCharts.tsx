import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { formatBRL, formatBRLShort, monthLabel, monthLongLabel, type PortfolioMetrics } from "@/lib/sales/payPortfolio";
import { INK } from "./PortfolioParts";

const axis = (tv?: boolean) => ({ fontSize: tv ? 16 : 11, fill: INK.muted });
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type TipRow = { color: string; label: string; value: string };
/** Prévia ao passar o mouse: mês por extenso, cada valor com sua cor e o número alinhado à direita. */
function ChartTip({ active, payload, label, rows, note }: {
  active?: boolean; payload?: { payload?: any }[]; label?: string;
  rows: (point: any) => TipRow[]; note?: (point: any) => string | null;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point || !label) return null;
  const extra = note?.(point);
  return (
    <div className="min-w-[11rem] rounded-lg border bg-popover px-3 py-2.5 text-popover-foreground shadow-md" data-testid="chart-tip">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{capital(monthLongLabel(label))}</p>
      <ul className="mt-1.5 space-y-1">
        {rows(point).map(row => (
          <li key={row.label} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.color }} />{row.label}</span>
            <span className="text-sm font-semibold tabular-nums">{row.value}</span>
          </li>
        ))}
      </ul>
      {extra && <p className="mt-1.5 border-t pt-1.5 text-[11px] text-muted-foreground">{extra}</p>}
    </div>
  );
}
const tipProps = { wrapperStyle: { outline: "none", zIndex: 20 }, offset: 12, isAnimationActive: false } as const;
const box = (tv?: boolean) => cn("w-full min-w-0", tv ? "h-full min-h-0" : "h-56");

function Empty({ tv }: { tv?: boolean }) {
  return <div className={cn(box(tv), "flex items-center justify-center text-sm text-muted-foreground")}>Sem dados para mostrar ainda.</div>;
}

export function MrrChart({ data, tv }: { data: PortfolioMetrics["mrrSeries"]; tv?: boolean }) {
  if (!data.some(d => d.mrrCents > 0)) return <Empty tv={tv} />;
  const last = data.length - 1;
  return (
    <div className={box(tv)}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 24, right: tv ? 110 : 76, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="mrr-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={INK.brand} stopOpacity={0.22} />
              <stop offset="100%" stopColor={INK.brand} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={INK.grid} strokeOpacity={0.6} />
          <XAxis dataKey="month" tickFormatter={monthLabel} tick={axis(tv)} axisLine={false} tickLine={false} interval={0} />
          <YAxis tickFormatter={v => formatBRLShort(v)} tick={axis(tv)} axisLine={false} tickLine={false} width={tv ? 90 : 64} />
          {!tv && <Tooltip {...tipProps} cursor={{ stroke: INK.muted, strokeDasharray: "3 3" }} content={<ChartTip rows={p => [{ color: INK.brand, label: "MRR", value: formatBRL(p.mrrCents) }]} />} />}
          <Area type="monotone" dataKey="mrrCents" stroke={INK.brand} strokeWidth={tv ? 3 : 2} fill="url(#mrr-fill)" isAnimationActive={!tv}>
            <LabelList dataKey="mrrCents" content={({ x, y, index, value }: any) => index === last
              ? <text x={Number(x) + 8} y={Number(y) + 4} fontSize={tv ? 18 : 12} fontWeight={600} fill={INK.neutral}>{formatBRLShort(Number(value))}</text>
              : null} />
          </Area>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CountBars({ data, tone, tv }: { data: { month: string; count: number }[]; tone?: "loss"; tv?: boolean }) {
  if (!data.some(d => d.count > 0)) return <Empty tv={tv} />;
  return (
    <div className={box(tv)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} strokeOpacity={0.6} />
          <XAxis dataKey="month" tickFormatter={monthLabel} tick={axis(tv)} axisLine={false} tickLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={axis(tv)} axisLine={false} tickLine={false} width={tv ? 40 : 28} />
          {!tv && <Tooltip {...tipProps} cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.6 }} content={<ChartTip rows={p => [{
            color: tone === "loss" ? INK.loss : INK.brand,
            label: tone === "loss" ? (p.count === 1 ? "Clínica que saiu" : "Clínicas que saíram") : (p.count === 1 ? "Nova ativação" : "Novas ativações"),
            value: String(p.count),
          }]} />} />}
          <Bar dataKey="count" fill={tone === "loss" ? INK.loss : INK.brand} radius={[4, 4, 0, 0]} maxBarSize={tv ? 56 : 32} isAnimationActive={!tv}>
            <LabelList dataKey="count" position="top" fontSize={tv ? 16 : 11} fill={INK.muted} formatter={(v: number) => (v > 0 ? v : "")} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashflowLegend({ tv }: { tv?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 font-normal text-muted-foreground", tv ? "text-base" : "text-xs")}>
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-success" /> Recebido</span>
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-info" /> A receber</span>
    </div>
  );
}

export function CashflowChart({ data, tv }: { data: PortfolioMetrics["cashflow"]; tv?: boolean }) {
  if (!data.some(d => d.receivedCents > 0 || d.receivableCents > 0)) return <Empty tv={tv} />;
  return (
    <div className={cn("overflow-x-auto", tv && "h-full")}>
      <div className={cn(box(tv), !tv && "min-w-[640px]")}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke={INK.grid} strokeOpacity={0.6} />
            <XAxis dataKey="month" tickFormatter={monthLabel} tick={axis(tv)} axisLine={false} tickLine={false} interval={0} />
            <YAxis tickFormatter={v => formatBRLShort(v)} tick={axis(tv)} axisLine={false} tickLine={false} width={tv ? 90 : 64} />
            {!tv && <Tooltip {...tipProps} cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.6 }} content={<ChartTip
              rows={p => [
                { color: INK.received, label: "Recebido", value: formatBRL(p.receivedCents) },
                { color: INK.receivable, label: "A receber", value: formatBRL(p.receivableCents) },
              ]}
              note={p => (p.projected ? "Previsão das parcelas já contratadas" : null)} />} />}
            <Bar dataKey="receivedCents" fill={INK.received} radius={[4, 4, 0, 0]} maxBarSize={tv ? 44 : 26} isAnimationActive={!tv} />
            <Bar dataKey="receivableCents" fill={INK.receivable} radius={[4, 4, 0, 0]} maxBarSize={tv ? 44 : 26} isAnimationActive={!tv}>
              {data.map(d => <Cell key={d.month} fillOpacity={d.projected ? 0.65 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Modo TV: tira os meses vazios do começo do gráfico; `keep` preserva meses antes do primeiro com valor. */
export function trimLeadingEmpty<T>(rows: T[], isEmpty: (row: T) => boolean, keep = 0): T[] {
  const first = rows.findIndex(row => !isEmpty(row));
  return first <= 0 ? rows : rows.slice(Math.max(0, first - keep));
}

export function RankingBars({ data, tv, onOpenSeller }: { data: PortfolioMetrics["ranking"]; tv?: boolean; onOpenSeller?: (seller: string) => void }) {
  const max = Math.max(...data.map(d => d.receivedCents), 0);
  if (!data.length) return <div className={cn("flex items-center justify-center text-muted-foreground", tv ? "h-full text-lg" : "h-40 text-sm")}>Sem vendas pagas no RykaPay ainda.</div>;
  return (
    <ol
      className={tv ? "grid h-full grid-flow-col content-center gap-x-10" : "divide-y"}
      style={tv ? { gridTemplateRows: `repeat(${Math.min(data.length, 4)}, minmax(0, auto))`, gridAutoColumns: "minmax(0, 1fr)" } : undefined}
      data-testid="ranking-rows"
    >
      {data.map((row, index) => (
        <li key={row.seller} className={cn("flex items-center gap-3", tv ? "min-w-0 py-1 text-lg" : "py-2.5 text-sm first:pt-0 last:pb-0")}>
          <span className={cn("w-5 shrink-0 text-right tabular-nums text-muted-foreground", tv ? "text-base" : "text-xs")}>{index + 1}</span>
          <span className={cn("min-w-0 font-medium leading-tight", tv ? "w-48 shrink truncate" : "flex-1 break-words sm:w-36 sm:flex-none sm:truncate")} title={row.seller}>{row.seller}</span>
          <span className={cn("min-w-0 flex-1 rounded-full bg-muted", tv ? "block h-2.5" : "hidden h-2 sm:block")}>
            <span className="block h-full rounded-full bg-foreground/80" style={{ width: max ? `${Math.max(2, (row.receivedCents / max) * 100)}%` : "0%" }} />
          </span>
          <span className={cn("shrink-0 text-right font-semibold tabular-nums", !tv && "sm:w-28")}>{formatBRL(row.receivedCents)}</span>
          {onOpenSeller && !tv && row.activeClinics > 0 ? (
            <button
              type="button" onClick={() => onOpenSeller(row.seller)} aria-label={`Ver as clínicas ativas de ${row.seller}`} title="Ver quem são"
              className="w-[4.75rem] shrink-0 rounded-full bg-muted px-2 py-0.5 text-center text-xs tabular-nums text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.activeClinics} {row.activeClinics === 1 ? "ativa" : "ativas"}
            </button>
          ) : (
            <span
              className={cn("shrink-0 rounded-full bg-muted px-2 py-0.5 text-center tabular-nums text-muted-foreground", tv ? "w-24 text-sm" : "w-[4.75rem] text-xs")}
              title={`${row.activeClinics} ${row.activeClinics === 1 ? "clínica ativa" : "clínicas ativas"}`}
            >
              {row.activeClinics} {row.activeClinics === 1 ? "ativa" : "ativas"}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

export function HealthDonut({ rate, tv }: { rate: number | null; tv?: boolean }) {
  const value = rate ?? 0;
  return (
    <div className={cn("relative shrink-0", tv ? "aspect-square h-full" : "h-40 w-40")}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={[{ v: value }, { v: 100 - value }]} dataKey="v" innerRadius="72%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
            <Cell fill={rate === null ? "hsl(var(--muted))" : "hsl(var(--muted-foreground))"} />
            <Cell fill="hsl(var(--muted))" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold tabular-nums">{rate === null ? "—" : `${rate.toFixed(1)}%`}</span>
        <span className="text-xs text-muted-foreground">adimplência</span>
      </div>
    </div>
  );
}
