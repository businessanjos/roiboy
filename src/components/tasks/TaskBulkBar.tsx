import { useState } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, Flag, Loader2, Trash2, User2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { TaskBulkAction, TaskBulkPriority } from "@/lib/tasks/bulkTasks";

interface StatusOption { id: string; name: string; color: string; is_completed_status: boolean }
interface UserOption { id: string; name: string }

interface Props {
  count: number;
  completedCount: number;
  visibleCount: number;
  allSelected: boolean;
  busy: boolean;
  statuses: StatusOption[];
  users: UserOption[];
  onToggleAll: (selected: boolean) => void;
  onApply: (action: TaskBulkAction) => Promise<void>;
  onCancel: () => void;
}

const PRIORITIES: [TaskBulkPriority, string][] = [["urgent", "Urgente"], ["high", "Alta"], ["medium", "Média"], ["low", "Baixa"]];

type Pending = { action: TaskBulkAction; label: string };

/** Barra de ações das tarefas selecionadas na lista de Tarefas. */
export function TaskBulkBar({ count, completedCount, visibleCount, allSelected, busy, statuses, users, onToggleAll, onApply, onCancel }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [pickDate, setPickDate] = useState(false);
  const [date, setDate] = useState("");
  const disabled = busy || count === 0;
  const completeStatus = statuses.find((s) => s.is_completed_status);
  const ask = (action: TaskBulkAction, label: string) => setPending({ action, label });
  const plural = count === 1 ? "tarefa" : "tarefas";
  const isDelete = pending?.action.kind === "delete";
  const run = async (action: TaskBulkAction) => { await onApply(action); setPending(null); setPickDate(false); };

  return (
    <>
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-card px-3 py-2 shadow-sm" aria-label="Ações das tarefas selecionadas">
        <Checkbox
          checked={allSelected ? true : count > 0 ? "indeterminate" : false}
          disabled={busy || visibleCount === 0}
          onCheckedChange={(v) => onToggleAll(v === true)}
          aria-label="Selecionar todas as tarefas da lista"
        />
        <span className="mr-auto text-sm font-medium tabular-nums" role="status">
          {count} {count === 1 ? "selecionada" : "selecionadas"}
        </span>

        {completeStatus && (
          <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={disabled}
            onClick={() => ask({ kind: "status", statusId: completeStatus.id, completes: true }, "Concluir tarefas")}>
            <CheckCircle2 className="h-4 w-4" />Concluir
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={disabled}><ArrowRight className="h-4 w-4" />Status</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {statuses.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => ask({ kind: "status", statusId: s.id, completes: s.is_completed_status }, `Mover para ${s.name}`)}>
                <span className="mr-2 h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={disabled}><Flag className="h-4 w-4" />Prioridade</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            {PRIORITIES.map(([priority, label]) => (
              <DropdownMenuItem key={priority} onSelect={() => ask({ kind: "priority", priority }, `Prioridade ${label.toLocaleLowerCase("pt-BR")}`)}>{label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={disabled} onClick={() => { setDate(""); setPickDate(true); }}>
          <CalendarDays className="h-4 w-4" />Prazo
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={disabled}><User2 className="h-4 w-4" />Responsável</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-72 w-56 overflow-y-auto">
            {users.map((u) => (
              <DropdownMenuItem key={u.id} onSelect={() => ask({ kind: "assignee", userId: u.id }, `Passar para ${u.name}`)}>{u.name}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button variant="outline" size="sm" className="h-9 gap-1.5 text-destructive hover:text-destructive" disabled={disabled}
          onClick={() => ask({ kind: "delete" }, "Excluir tarefas")}>
          <Trash2 className="h-4 w-4" />Excluir
        </Button>

        <Button variant="ghost" size="sm" className="h-9 gap-1.5" disabled={busy} onClick={onCancel}>
          <X className="h-4 w-4" />Cancelar
        </Button>
      </div>

      <AlertDialog open={!!pending || pickDate} onOpenChange={(open) => { if (!open && !busy) { setPending(null); setPickDate(false); } }}>
        <AlertDialogContent className="max-w-[min(28rem,calc(100vw-2rem))]">
          {pickDate ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Alterar prazo</AlertDialogTitle>
                <AlertDialogDescription>Novo prazo para {count} {plural}.</AlertDialogDescription>
              </AlertDialogHeader>
              <DateField value={date} onChange={(e) => setDate(e.target.value)} aria-label="Novo prazo" />
              <AlertDialogFooter className="gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setPickDate(false)}>Cancelar</Button>
                <Button variant="outline" disabled={disabled} onClick={() => run({ kind: "due_date", date: null })}>Remover prazo</Button>
                <Button disabled={disabled || !date} className="gap-2" onClick={() => run({ kind: "due_date", date })}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}Aplicar
                </Button>
              </AlertDialogFooter>
            </>
          ) : pending ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{pending.label}</AlertDialogTitle>
                <AlertDialogDescription>
                  {isDelete
                    ? `${count} ${plural} ${count === 1 ? "será excluída" : "serão excluídas"} para sempre. Esta ação não pode ser desfeita.${completedCount > 0 ? ` ${completedCount} já ${completedCount === 1 ? "está concluída e sairá" : "estão concluídas e sairão"} do histórico.` : ""}`
                    : `${count} ${plural} ${count === 1 ? "será alterada" : "serão alteradas"}.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>Cancelar</Button>
                <Button variant={isDelete ? "destructive" : "default"} disabled={disabled} className="gap-2" onClick={() => run(pending.action)}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}{isDelete ? `Excluir ${count}` : "Confirmar"}
                </Button>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
