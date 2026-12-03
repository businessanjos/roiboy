import { describe, it, expect } from "vitest";
import { attachTaskRelations, collectRelationIds, mergeTaskPages, nextAutoLoadStep, toIdMap } from "../taskRelations";

const rows = [
  { id: "t1", deal_id: "d1", lead_id: null, client_id: null, assigned_to: "u1", activity_type_id: "a1" },
  { id: "t2", deal_id: "d1", lead_id: "l1", client_id: "c1", assigned_to: "u1", activity_type_id: null },
  { id: "t3", deal_id: "d2", lead_id: null, client_id: null, assigned_to: null, activity_type_id: "a1" },
];

describe("vínculos das tarefas lidos por id", () => {
  it("pede cada negócio, pessoa e tipo uma única vez", () => {
    expect(collectRelationIds(rows)).toEqual({
      clientIds: ["c1"], dealIds: ["d1", "d2"], leadIds: ["l1"], userIds: ["u1"], activityTypeIds: ["a1"],
    });
  });

  it("monta a tarefa no formato da tela e deixa nulo o que a pessoa não pode ver", () => {
    const out = attachTaskRelations(rows, {
      clients: toIdMap([{ id: "c1", full_name: "Clínica A" }]),
      deals: toIdMap([{ id: "d1", title: "Negócio 1" }]), // d2 oculto pelas permissões
      leads: toIdMap([{ id: "l1", full_name: "Lead 1" }]),
      users: toIdMap([{ id: "u1", name: "Ana" }]),
      activityTypes: toIdMap([{ id: "a1", name: "Ligação" }]),
    });
    expect(out[0]).toMatchObject({ id: "t1", deals: { title: "Negócio 1" }, leads: null, clients: null, assigned_user: { name: "Ana" } });
    expect(out[1]).toMatchObject({ clients: { full_name: "Clínica A" }, leads: { full_name: "Lead 1" }, activity_type: null });
    expect(out[2]).toMatchObject({ deals: null, assigned_user: null, activity_type: { name: "Ligação" } });
    expect(out.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
  });
});

describe("blocos carregados ao rolar", () => {
  it("junta os blocos na ordem sem repetir tarefa", () => {
    const merged = mergeTaskPages([{ rows: [{ id: "a" }, { id: "b" }] }, { rows: [{ id: "b" }, { id: "c" }] }]);
    expect(merged.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("mostra primeiro o que já foi carregado, depois busca mais histórico", () => {
    expect(nextAutoLoadStep({ shown: 50, loaded: 1000, hasMore: true, fetchesWithoutScroll: 0 })).toBe("reveal");
    expect(nextAutoLoadStep({ shown: 1000, loaded: 1000, hasMore: true, fetchesWithoutScroll: 0 })).toBe("fetch");
    expect(nextAutoLoadStep({ shown: 1000, loaded: 1000, hasMore: false, fetchesWithoutScroll: 0 })).toBe("none");
  });

  it("para de buscar sozinho depois de 3 buscas seguidas sem a pessoa rolar", () => {
    expect(nextAutoLoadStep({ shown: 4, loaded: 4, hasMore: true, fetchesWithoutScroll: 2 })).toBe("fetch");
    expect(nextAutoLoadStep({ shown: 4, loaded: 4, hasMore: true, fetchesWithoutScroll: 3 })).toBe("pause");
  });
});
