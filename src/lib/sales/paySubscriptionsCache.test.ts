import { describe, expect, it } from "vitest";
import type { PayResult } from "@/lib/rykaPay";
import { readPaySubscriptionsCache, writePaySubscriptionsCache } from "./paySubscriptionsCache";

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}
const owner = { accountId: "account-1", userId: "user-1" };
const target = { clientId: "client-1" };
const result: PayResult = { state: "ready", subscriptions: [], partial: false, generatedAt: "2026-11-30T18:00:00.000Z", productName: "CR" };

describe("cache da aba Assinaturas", () => {
  it("devolve a última leitura sem prazo de expiração", () => {
    const storage = memory();
    writePaySubscriptionsCache(owner, target, result, storage);
    expect(readPaySubscriptionsCache(owner, target, storage)).toEqual({ data: result, at: Date.parse(result.generatedAt) });
  });

  it("não compartilha leitura entre pessoas, contas ou clientes", () => {
    const storage = memory();
    writePaySubscriptionsCache(owner, target, result, storage);
    expect(readPaySubscriptionsCache({ ...owner, userId: "user-2" }, target, storage)).toBeNull();
    expect(readPaySubscriptionsCache({ ...owner, accountId: "account-2" }, target, storage)).toBeNull();
    expect(readPaySubscriptionsCache(owner, { clientId: "client-2" }, storage)).toBeNull();
  });

  it("descarta conteúdo incompleto ou corrompido", () => {
    const storage = memory();
    storage.setItem("roy:pay-subscriptions:v1:account-1:user-1:-:client-1", "{oops");
    expect(readPaySubscriptionsCache(owner, target, storage)).toBeNull();
    storage.setItem("roy:pay-subscriptions:v1:account-1:user-1:-:client-1", JSON.stringify({ generatedAt: "inválida" }));
    expect(readPaySubscriptionsCache(owner, target, storage)).toBeNull();
    expect(storage.map.size).toBe(0);
  });
});
