import { useState } from "react";
import { Loader2 } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSaveClientMonthGoal } from "@/hooks/useCsClinicGoals";
import { parseCurrencyInput } from "@/lib/cs/clientRevenue";
import { cn } from "@/lib/utils";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });

export function ClinicGoalEditor({ clientId, clientName, month, value, className }: { clientId: string; clientName: string; month: string; value?: { goal?: number | null; manualGoal?: number | null; rykaGoal?: number | null }; className?: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const save = useSaveClientMonthGoal();
  const parsed = parseCurrencyInput(draft);
  const submit = async (next: number | null) => {
    try {
      await save.mutateAsync({ clientId, month, value: next });
      toast.success(next === null ? "Meta do Clínica Ryka restaurada." : "Meta atualizada no ROY.");
      setOpen(false);
    } catch {
      toast.error("Não foi possível salvar a meta. Tente novamente.");
    }
  };
  return <Popover open={open} onOpenChange={next => { if (save.isPending) return; if (next) setDraft(value?.goal?.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) ?? ""); setOpen(next); }}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" aria-label={`Editar meta de ${clientName}`} className={cn("inline-flex h-auto min-h-7 rounded-sm p-0 align-baseline text-inherit hover:bg-transparent hover:text-inherit hover:underline", className)}>{value?.goal ? brl(value.goal).replace(/,00$/, "") : <span className="text-xs text-muted-foreground underline decoration-dashed underline-offset-4">Definir meta</span>}</Button></PopoverTrigger>
    <PopoverContent align="start" className="w-72 space-y-3 p-3">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (parsed !== null && parsed > 0) void submit(parsed); }}>
        <div><label htmlFor={`goal-${clientId}-${month}`} className="text-xs font-medium">Meta de {format(new Date(`${month}-01T12:00:00`), "MMMM 'de' yyyy", { locale: ptBR })}</label><p className="truncate text-xs text-muted-foreground">{clientName}</p></div>
        <div className="relative"><span className="pointer-events-none absolute left-3 top-2.5 text-sm text-muted-foreground">R$</span><Input id={`goal-${clientId}-${month}`} autoFocus inputMode="decimal" className="h-10 pl-9 tabular-nums" value={draft} onChange={e => setDraft(e.target.value)} placeholder="0,00" /></div>
        {value?.rykaGoal != null && <p className="text-xs text-muted-foreground">Meta no Clínica Ryka: {brl(value.rykaGoal)}.</p>}
        <p className="text-xs text-muted-foreground">Este ajuste vale no ROY; não altera o cadastro no Clínica Ryka.</p>
        <div className="flex items-center justify-between gap-2">{value?.manualGoal != null ? <Button type="button" variant="ghost" size="sm" className="h-9 px-2 text-xs text-muted-foreground" disabled={save.isPending} onClick={() => void submit(null)}>{value.rykaGoal != null ? "Usar meta do Clínica Ryka" : "Remover ajuste"}</Button> : <span />}<Button type="submit" size="sm" disabled={save.isPending || parsed === null || parsed <= 0}>{save.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Salvar</Button></div>
      </form>
    </PopoverContent>
  </Popover>;
}