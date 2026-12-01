import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSaveClientMonthRevenue } from "@/hooks/useCsClinicGoals";
import { parseCurrencyInput } from "@/lib/cs/clientRevenue";
import type { ClinicRevenue } from "@/lib/cs/clinicGoalMetrics";
import { cn } from "@/lib/utils";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const monthLabel = (month: string) => format(new Date(`${month}-01T12:00:00`), "MMMM 'de' yyyy", { locale: ptBR });

/** Clique no valor para a consultora informar ou corrigir o faturamento do mês; vale para a ficha e para Metas & faturamento. */
export function ClinicRevenueEditor({ clientId, clientName, month, value, className, onSaved }: { clientId: string; clientName: string; month: string; value: Partial<ClinicRevenue> | undefined; className?: string; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const save = useSaveClientMonthRevenue();
  const shown = value?.revenue ?? null;
  const manual = value?.manualRevenue ?? null;
  const ryka = value?.rykaRevenue ?? null;

  const onOpenChange = (next: boolean) => {
    if (next) setDraft((manual ?? shown)?.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) ?? "");
    setOpen(next);
  };
  const submit = async (next: number | null) => {
    if (next !== null && next < 0) { toast.error("Informe um valor válido."); return; }
    try {
      await save.mutateAsync({ clientId, month, value: next });
      if (next === null) toast.success("Valor informado removido.");
      else if (ryka !== null && ryka > next) toast.info(`Salvo. O Clínica Ryka informou ${brl(ryka)}, que é maior, então é ele que aparece.`);
      else toast.success("Faturamento atualizado.");
      setOpen(false);
      onSaved?.();
    } catch {
      toast.error("Não foi possível salvar o faturamento. Tente novamente.");
    }
  };
  const parsed = parseCurrencyInput(draft);

  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild>
      <button type="button" aria-label={`Editar faturamento de ${clientName}`} className={cn("group/rev inline-flex min-h-7 items-center gap-1 rounded-sm align-baseline font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
        {shown !== null ? brl(shown).replace(/,00$/, "") : <span className="text-xs font-normal text-muted-foreground underline decoration-dashed underline-offset-4">Informar faturamento</span>}
        <Pencil className={cn("h-3 w-3 shrink-0 text-muted-foreground opacity-60 group-hover/rev:opacity-100", value?.adjusted && "text-primary opacity-100")} />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-72 space-y-3 p-3">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (parsed !== null) void submit(parsed); }}>
        <div>
          <label htmlFor={`rev-${clientId}-${month}`} className="text-xs font-medium">Faturamento de <span>{monthLabel(month)}</span></label>
          <p className="truncate text-xs text-muted-foreground">{clientName}</p>
        </div>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-2.5 text-sm text-muted-foreground">R$</span>
          <Input id={`rev-${clientId}-${month}`} autoFocus inputMode="decimal" className="h-10 pl-9 tabular-nums" placeholder="0,00" value={draft} onChange={e => setDraft(e.target.value)} />
        </div>
        {ryka !== null && <p className="text-xs text-muted-foreground">Clínica Ryka informou {brl(ryka)}.{manual !== null && ryka > manual ? ` Como é maior que o valor informado pela equipe (${brl(manual)}), é ele que vale.` : " Se ele passar do valor informado aqui, volta a valer o do Clínica Ryka."}</p>}
        <div className="flex items-center justify-between gap-2">
          {manual !== null ? <Button type="button" variant="ghost" size="sm" className="h-9 px-2 text-xs text-muted-foreground" disabled={save.isPending} onClick={() => void submit(null)}>{ryka !== null ? "Usar o do Clínica Ryka" : "Remover valor"}</Button> : <span />}
          <Button type="submit" size="sm" className="h-9" disabled={save.isPending || parsed === null}>{save.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Salvar</Button>
        </div>
      </form>
    </PopoverContent>
  </Popover>;
}
