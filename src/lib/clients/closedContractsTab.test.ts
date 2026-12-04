import { describe, expect, it } from "vitest";
import {
  isClosedTabFilter,
  pickClosedTabClientIds,
} from "../../../supabase/functions/list-clients/closedContractsTab";

describe("aba Cancelados da lista de clientes", () => {
  it("tira quem só encerrou um contrato antigo e segue com outro ativo", () => {
    const ids = pickClosedTabClientIds([
      { client_id: "a", status: "ended" },
      { client_id: "a", status: "active" },
    ]);
    expect(ids).toEqual([]);
  });

  it("mantém o contrato cancelado na aba, mesmo com outro contrato ativo", () => {
    const ids = pickClosedTabClientIds([
      { client_id: "b", status: "cancelled" },
      { client_id: "b", status: "active" },
      { client_id: "c", status: "dismissed" },
    ]);
    expect(ids.sort()).toEqual(["b", "c"]);
  });

  it("mantém quem encerrou e não tem contrato em andamento", () => {
    const ids = pickClosedTabClientIds([
      { client_id: "d", status: "ended" },
      { client_id: "e", status: "ended" },
      { client_id: "e", status: "paused" },
    ]);
    expect(ids).toEqual(["d"]);
  });

  it("só reconhece o filtro exato da aba", () => {
    expect(isClosedTabFilter("cancelled,dismissed,ended")).toBe(true);
    expect(isClosedTabFilter("cancelled")).toBe(false);
    expect(isClosedTabFilter("ended")).toBe(false);
  });
});
