import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import type { InstallmentCheck, InstallmentStatus } from "../../../../../supabase/functions/_shared/crCommission";
import { INSTALLMENT_LABEL, INSTALLMENT_ORDER } from "@/lib/sales/crCommissionView";
import { formatBRL } from "@/lib/sales/payPortfolio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const dayBR = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : "—");
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
// Verde só para o que foi pago, azul para o que ainda vai vencer, vermelho só para cancelamento.
const TONE: Record<InstallmentStatus, string> = {
  paga: "border-transparent bg-success/15 text-success",
  a_vencer: "border-transparent bg-info/15 text-info",
  em_atraso: "border-warning/50 bg-warning/15 text-foreground",
  cancelada: "border-transparent bg-destructive/10 text-destructive",
};
const GRID = "grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-3 px-4 sm:grid-cols-[minmax(0,1fr)_6.5rem_7.5rem_7rem] sm:px-6";

/** Resultado do botão Apurar: cada parcela do período com a situação que o RykaPay informou agora. Só leitura. */
export function CommissionCheckDialog({ open, onOpenChange, rows, periodLabel, today, running, error, partial, hasCachedData, onRetry, onOpenDeal }: {
  open: boolean; onOpenChange: (open: boolean) => void; rows: InstallmentCheck[]; periodLabel: string; today: string;
  running: boolean; error: string | null; partial: boolean; hasCachedData: boolean; onRetry: () => void; onOpenDeal: (dealId: string) => void;
}) {
  const [status, setStatus] = useState<"todas" | InstallmentStatus>("todas");
  const [search, setSearch] = useState("");
  useEffect(() => { if (open) { setStatus("todas"); setSearch(""); } }, [open]);

  const counts = useMemo(() => {
    const map: Record<InstallmentStatus, number> = { paga: 0, a_vencer: 0, em_atraso: 0, cancelada: 0 };
    for (const r of rows) map[r.status] += 1;
    return map;
  }, [rows]);
  const shown = useMemo(() => {
    const words = normalize(search).trim().split(/\s+/).filter(Boolean);
    return rows.filter(r => (status === "todas" || r.status === status)
      && words.every(w => normalize(`${r.clinicName} ${r.recipientName}`).includes(w)));
  }, [rows, status, search]);
  const unpaid = counts.em_atraso + counts.cancelada;
  const showResults = hasCachedData || (!running && !error);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(760px,88dvh)] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-lg p-0" data-testid="commission-check-dialog">
        <DialogHeader className="shrink-0 border-b px-4 py-5 text-left sm:px-6">
          <div className="flex items-center gap-3 pr-6">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" strokeWidth={1.5} /></div>
            <div className="space-y-1">
              <DialogTitle className="text-lg">Conferência com o RykaPay</DialogTitle>
              <DialogDescription>Parcelas de {periodLabel}, com a situação que o RykaPay informa.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {running && !hasCachedData && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            <p className="text-sm font-medium">Consultando o RykaPay</p>
            <p className="max-w-sm text-sm text-muted-foreground">Estou conferindo parcela por parcela. Pode levar até um minuto.</p>
          </div>
        )}

        {!running && error && !hasCachedData && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
            <AlertTriangle className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
            <p className="max-w-sm text-sm">{error}</p>
            <p className="max-w-sm text-sm text-muted-foreground">A apuração não foi alterada.</p>
          </div>
        )}

        {showResults && (
          <>
            <div className="shrink-0 space-y-3 border-b bg-muted/20 px-4 py-3 sm:px-6">
              {running && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  Buscando novidades no RykaPay. A última leitura continua visível.
                </p>
              )}
              {!running && error && (
                <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  {error} A última leitura foi mantida; a apuração não foi alterada.
                </p>
              )}
              {!running && !error && partial && (
                <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  O RykaPay não respondeu tudo nesta consulta, então a apuração não foi alterada e a lista abaixo pode estar incompleta. Confira de novo em instantes.
                </p>
              )}
              {!running && !error && !partial && rows.length > 0 && (
                <p className="text-sm">
                  {unpaid === 0
                    ? <><span className="font-medium">Nenhuma parcela em atraso ou cancelada.</span> <span className="text-muted-foreground">A apuração foi atualizada com esta consulta.</span></>
                    : <><span className="font-medium">{unpaid} {unpaid === 1 ? "parcela não foi paga" : "parcelas não foram pagas"}.</span> <span className="text-muted-foreground">Elas não entram na comissão; a apuração foi atualizada com esta consulta.</span></>}
                </p>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Situação da parcela">
                {(["todas", ...INSTALLMENT_ORDER] as const).map(key => {
                  const count = key === "todas" ? rows.length : counts[key];
                  return (
                    <Button key={key} type="button" size="sm" variant={status === key ? "default" : "outline"} className="h-11 gap-1.5 sm:h-9" aria-pressed={status === key} onClick={() => setStatus(key)}>
                      {key === "todas" ? "Todas" : INSTALLMENT_LABEL[key]} <span className="tabular-nums opacity-70">{count}</span>
                    </Button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                  <Input className="h-11 pl-9 pr-11 text-base sm:text-sm" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar clínica ou vendedor" aria-label="Buscar parcela" />
                  {search && <Button variant="ghost" size="icon" className="absolute right-0 top-0 h-11 w-11" aria-label="Limpar busca" onClick={() => setSearch("")}><X className="h-4 w-4" /></Button>}
                </div>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{shown.length} de {rows.length}</span>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className={cn(GRID, "sticky top-0 z-10 h-10 border-b bg-muted text-[11px] font-medium uppercase text-muted-foreground")}>
                <span>Clínica</span><span className="hidden sm:block">Vencimento</span><span className="hidden text-right sm:block">Valor</span><span>Situação</span>
              </div>
              {shown.length === 0 ? (
                <div className="space-y-2 p-6 text-center text-sm text-muted-foreground">
                  <p>{rows.length === 0 ? `O RykaPay não tem parcelas em ${periodLabel} para este filtro.` : "Nenhuma parcela encontrada."}</p>
                  {rows.length > 0 && <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setStatus("todas"); }}>Limpar busca</Button>}
                </div>
              ) : shown.map(r => (
                <div key={r.key} className={cn(GRID, "h-[60px] border-b border-border/60 text-sm last:border-0")} data-testid="commission-check-row">
                  <div className="min-w-0">
                    <button type="button" className="block max-w-full truncate text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none" onClick={() => onOpenDeal(r.dealId)}>{r.clinicName}</button>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.recipientName}
                      <span className="sm:hidden"> · {dayBR(r.dueDate)} · {r.amountCents === null ? "—" : formatBRL(r.amountCents)}</span>
                    </p>
                  </div>
                  <span className="hidden tabular-nums text-muted-foreground sm:block">{dayBR(r.dueDate)}</span>
                  <span className="hidden text-right tabular-nums sm:block">{r.amountCents === null ? "—" : formatBRL(r.amountCents)}</span>
                  <div className="min-w-0">
                    <Badge variant="outline" className={cn("whitespace-nowrap font-medium", TONE[r.status])}>{INSTALLMENT_LABEL[r.status]}</Badge>
                    {r.status === "paga" && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{r.day > today ? `entra em ${dayBR(r.day).slice(0, 5)}` : `em ${dayBR(r.paidOn).slice(0, 5)}`}</p>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
          <Button variant="outline" className="h-11 sm:h-9" onClick={onRetry} disabled={running}>
            <RefreshCw className={cn("h-4 w-4", running && "animate-spin")} strokeWidth={1.5} /> {running ? "Atualizando" : error ? "Tentar de novo" : "Conferir de novo"}
          </Button>
          <Button className="h-11 sm:h-9" onClick={() => onOpenChange(false)}>Fechar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
