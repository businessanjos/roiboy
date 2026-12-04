import { useEffect, useState } from "react";
import { History, Loader2, RotateCcw } from "lucide-react";
import { formatBRL } from "@/lib/sales/payPortfolio";
import { formatRate } from "@/lib/sales/crCommissionView";
import { formatReceivedDraft, parseReceivedInput } from "@/lib/receivedValueFormat";
import type { CommissionAdjustmentRow, CommissionEntryRow } from "@/hooks/useCrCommissions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const when = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Correção do valor de um lançamento de comissão: só administrador, com motivo, e o histórico de quem mudou o quê. */
export function CommissionBaseDialog({ entry, history, canEdit, lockedReason, pending, onSave, onClose }: {
  entry: CommissionEntryRow | null;
  /** Correções deste lançamento, da mais recente para a mais antiga. */
  history: CommissionAdjustmentRow[];
  canEdit: boolean;
  /** Por que não dá para editar (mês fechado, sem permissão…), quando `canEdit` é falso. */
  lockedReason?: string;
  pending: boolean;
  onSave: (input: { baseCents: number | null; reason: string }) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => { setDraft(entry ? String(entry.base_cents) : ""); setReason(""); }, [entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!entry) return null;

  const cents = draft === "" ? null : Number(draft);
  const corrected = history[0]?.new_base_cents != null;
  const original = corrected ? history[0].original_base_cents : null;
  const reasonOk = reason.trim().length >= 5;
  const changed = cents !== null && cents !== entry.base_cents;
  const preview = cents === null ? null : Math.round((cents * entry.rate_percent) / 100);

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Valor do lançamento</DialogTitle>
          <DialogDescription>{entry.clinic_name} · {entry.recipient_name}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Valor atual</dt><dd className="font-semibold tabular-nums">{formatBRL(entry.base_cents)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Taxa</dt><dd className="font-semibold tabular-nums">{formatRate(entry.rate_percent)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Comissão</dt><dd className="font-semibold tabular-nums">{formatBRL(entry.commission_cents)}</dd></div>
          </dl>
          {original !== null && <p className="text-xs text-muted-foreground">Valor informado pelo RykaPay: <span className="tabular-nums">{formatBRL(original)}</span></p>}

          {canEdit ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="commission-base">Novo valor (R$)</Label>
                <Input id="commission-base" inputMode="numeric" className="h-11 text-base tabular-nums sm:text-sm" value={formatReceivedDraft(draft)} placeholder="0,00"
                  onChange={e => setDraft(parseReceivedInput(e.target.value).replace(/^0+(?=\d)/, "").slice(0, 10))} />
                {changed && preview !== null && <p className="text-xs text-muted-foreground">A comissão deste lançamento passa a ser <span className="font-medium text-foreground tabular-nums">{formatBRL(preview)}</span>.</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="commission-reason">Motivo <span className="text-muted-foreground">(obrigatório)</span></Label>
                <Textarea id="commission-reason" rows={3} maxLength={500} className="text-base sm:text-sm" value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: venda antiga, parte paga no Pix e parte no cartão." />
              </div>
              <p className="text-xs text-muted-foreground">Muda só este lançamento e o total do mês deste vendedor. Meses já aprovados, pagos ou arquivados não são alterados.</p>
            </div>
          ) : lockedReason ? <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">{lockedReason}</p> : null}

          <section aria-label="Histórico de correções" className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground"><History className="h-3.5 w-3.5" /> Histórico</h3>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma correção feita neste lançamento.</p> : (
              <ol className="space-y-3 border-l pl-4">
                {history.map(h => (
                  <li key={h.id} className="text-sm" data-testid="commission-adjustment">
                    <p className="tabular-nums"><span className="text-muted-foreground line-through">{formatBRL(h.previous_base_cents)}</span> → <span className="font-medium">{h.new_base_cents === null ? `${formatBRL(h.original_base_cents)} (valor do RykaPay)` : formatBRL(h.new_base_cents)}</span></p>
                    <p className="text-muted-foreground">{h.reason}</p>
                    <p className="text-xs text-muted-foreground">{h.created_by_name} · {when(h.created_at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <DialogFooter className="flex-col gap-2 border-t px-6 py-4 sm:flex-row sm:justify-between">
          {canEdit && corrected ? (
            <Button type="button" variant="ghost" className="h-11 gap-2" disabled={pending || !reasonOk} title={reasonOk ? undefined : "Escreva o motivo para voltar ao valor do RykaPay"} onClick={() => onSave({ baseCents: null, reason: reason.trim() })}>
              <RotateCcw className="h-4 w-4" /> Voltar ao valor do RykaPay
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={onClose}>{canEdit ? "Cancelar" : "Fechar"}</Button>
            {canEdit && <Button type="button" className="h-11" disabled={pending || !changed || !reasonOk} onClick={() => onSave({ baseCents: cents as number, reason: reason.trim() })}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar valor
            </Button>}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
