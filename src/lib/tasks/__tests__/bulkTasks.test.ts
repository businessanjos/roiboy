import { describe, it, expect, vi } from "vitest";
import { planTaskBulkAction, pruneTaskSelection, runTaskBulkSteps } from "../bulkTasks";

const NOW = "2026-12-04T17:00:00.000Z";
const open = { id: "a", completed_at: null };
const done = { id: "b", completed_at: "2026-11-01T10:00:00.000Z" };

describe("ações em grupo das tarefas", () => {
  it("concluir marca a data só em quem estava aberta e preserva a de quem já estava concluída", () => {
    const steps = planTaskBulkAction([open, done], { kind: "status", statusId: "s-done", completes: true }, NOW);
    expect(steps).toEqual([
      { ids: ["a"], patch: { custom_status_id: "s-done", completed_at: NOW } },
      { ids: ["b"], patch: { custom_status_id: "s-done" } },
    ]);
  });

  it("mover para um status aberto reabre todas", () => {
    expect(planTaskBulkAction([open, done], { kind: "status", statusId: "s-open", completes: false }, NOW)).toEqual([
      { ids: ["a", "b"], patch: { custom_status_id: "s-open", completed_at: null } },
    ]);
  });

  it("prioridade, prazo e responsável alteram só o próprio campo", () => {
    expect(planTaskBulkAction([open], { kind: "priority", priority: "high" }, NOW)[0].patch).toEqual({ priority: "high" });
    expect(planTaskBulkAction([open], { kind: "due_date", date: null }, NOW)[0].patch).toEqual({ due_date: null });
    expect(planTaskBulkAction([open], { kind: "assignee", userId: "u1" }, NOW)[0].patch).toEqual({ assigned_to: "u1" });
  });

  it("excluir atinge exatamente as selecionadas e nada sem seleção", () => {
    expect(planTaskBulkAction([open, done], { kind: "delete" }, NOW)).toEqual([{ ids: ["a", "b"], patch: null }]);
    expect(planTaskBulkAction([], { kind: "delete" }, NOW)).toEqual([]);
  });

  it("a seleção perde o que saiu da lista visível", () => {
    expect([...pruneTaskSelection(new Set(["a", "b", "c"]), ["b", "c", "d"])]).toEqual(["b", "c"]);
  });

  it("conta como alteradas só as linhas confirmadas e segue após um lote com erro", async () => {
    const ids = Array.from({ length: 5 }, (_, i) => `t${i}`);
    const run = vi.fn()
      .mockResolvedValueOnce({ data: [{ id: "t0" }], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "x" } })
      .mockResolvedValueOnce({ data: [{ id: "t4" }], error: null });
    const result = await runTaskBulkSteps([{ ids, patch: { priority: "low" } }], run, 2);
    expect(run).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ changed: 2, failed: 3 });
  });
});
