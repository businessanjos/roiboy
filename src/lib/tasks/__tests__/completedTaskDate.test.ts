import { describe, expect, it } from "vitest";
import { countCompletedTasksByDate } from "../searchTasksRpcParams";

describe("totais pela Data da tarefa", () => {
  it("conta as quatro tarefas de 04/12 mesmo quando uma foi concluída em 30/11", () => {
    const tasks = [
      { due_date: "2026-12-04", completed_at: "2026-12-04T18:36:00Z", custom_status_id: "done" },
      { due_date: "2026-12-04", completed_at: "2026-12-04T17:59:00Z", custom_status_id: "done" },
      { due_date: "2026-12-04", completed_at: "2026-12-04T14:52:00Z", custom_status_id: "done" },
      { due_date: "2026-12-04", completed_at: "2026-11-30T20:57:00Z", custom_status_id: "done" },
      { due_date: "2026-11-30", completed_at: "2026-12-04T12:00:00Z", custom_status_id: "done" },
      { due_date: "2026-12-04", completed_at: null, custom_status_id: "pending" },
    ];
    expect(countCompletedTasksByDate(tasks, ["done"], "2026-12-04", "2026-12-04")).toBe(4);
  });

  it("não inventa uma data a partir do clique quando a tarefa não tem Data", () => {
    const tasks = [{ due_date: null, completed_at: "2026-12-04T12:00:00Z", custom_status_id: null }];
    expect(countCompletedTasksByDate(tasks, [], "2026-12-04", "2026-12-04")).toBe(0);
    expect(countCompletedTasksByDate(tasks, [])).toBe(1);
  });
});