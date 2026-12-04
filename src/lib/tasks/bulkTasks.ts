/**
 * Ações em grupo da tela de Tarefas: o que cada ação grava e em quais tarefas.
 * Regras puras; a tela só executa os passos devolvidos por `planTaskBulkAction`.
 */
export type TaskBulkPriority = "low" | "medium" | "high" | "urgent";

export type TaskBulkAction =
  | { kind: "status"; statusId: string; completes: boolean }
  | { kind: "priority"; priority: TaskBulkPriority }
  | { kind: "due_date"; date: string | null }
  | { kind: "assignee"; userId: string }
  | { kind: "delete" };

export interface BulkTaskRef {
  id: string;
  completed_at: string | null;
}

export interface TaskBulkStep {
  ids: string[];
  /** null = excluir. */
  patch: Record<string, string | null> | null;
}

export const BULK_BATCH = 150;

/**
 * Passos de gravação de uma ação em grupo. Ao concluir, quem já estava
 * concluída mantém a data original de conclusão e só troca de status.
 */
export function planTaskBulkAction(tasks: BulkTaskRef[], action: TaskBulkAction, nowIso: string): TaskBulkStep[] {
  const ids = tasks.map((t) => t.id);
  if (ids.length === 0) return [];
  switch (action.kind) {
    case "delete":
      return [{ ids, patch: null }];
    case "priority":
      return [{ ids, patch: { priority: action.priority } }];
    case "due_date":
      return [{ ids, patch: { due_date: action.date } }];
    case "assignee":
      return [{ ids, patch: { assigned_to: action.userId } }];
    case "status": {
      if (!action.completes) return [{ ids, patch: { custom_status_id: action.statusId, completed_at: null } }];
      const already = tasks.filter((t) => t.completed_at).map((t) => t.id);
      const fresh = tasks.filter((t) => !t.completed_at).map((t) => t.id);
      const steps: TaskBulkStep[] = [];
      if (fresh.length) steps.push({ ids: fresh, patch: { custom_status_id: action.statusId, completed_at: nowIso } });
      if (already.length) steps.push({ ids: already, patch: { custom_status_id: action.statusId } });
      return steps;
    }
  }
}

/** Mantém na seleção só o que continua visível na lista. */
export function pruneTaskSelection(selected: ReadonlySet<string>, visibleIds: Iterable<string>): Set<string> {
  const visible = new Set(visibleIds);
  return new Set([...selected].filter((id) => visible.has(id)));
}

/** Executa os passos em lotes; devolve quantas tarefas foram de fato alteradas. */
export async function runTaskBulkSteps(
  steps: TaskBulkStep[],
  runBatch: (ids: string[], patch: TaskBulkStep["patch"]) => Promise<{ data: { id: string }[] | null; error: { message: string } | null }>,
  batchSize = BULK_BATCH,
): Promise<{ changed: number; failed: number }> {
  let changed = 0;
  let failed = 0;
  for (const step of steps) {
    for (let i = 0; i < step.ids.length; i += batchSize) {
      const batch = step.ids.slice(i, i + batchSize);
      const { data, error } = await runBatch(batch, step.patch);
      const ok = error ? 0 : (data?.length ?? 0);
      changed += ok;
      failed += batch.length - ok;
    }
  }
  return { changed, failed };
}
