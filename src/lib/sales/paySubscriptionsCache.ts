import type { PayResult } from "@/lib/rykaPay";

export type PaySubscriptionsTarget = { dealId?: string; clientId?: string };
export type PaySubscriptionsCacheOwner = { accountId?: string | null; userId?: string | null };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const PREFIX = "roy:pay-subscriptions:v1:";
const store = (): Store | null => {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
};

function cacheKey(owner: PaySubscriptionsCacheOwner, target: PaySubscriptionsTarget): string | null {
  if (!owner.accountId || !owner.userId || (!target.dealId && !target.clientId)) return null;
  return `${PREFIX}${encodeURIComponent(owner.accountId)}:${encodeURIComponent(owner.userId)}:${target.dealId ?? "-"}:${target.clientId ?? "-"}`;
}

/** A leitura pertence somente à mesma pessoa, conta e negócio/cliente. Não expira sozinha: Atualizar é quem relê. */
export function readPaySubscriptionsCache(
  owner: PaySubscriptionsCacheOwner,
  target: PaySubscriptionsTarget,
  storage: Store | null = store(),
): { data: PayResult; at: number } | null {
  const key = cacheKey(owner, target);
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw) as PayResult;
    const at = Date.parse(data?.generatedAt);
    if (!Array.isArray(data?.subscriptions) || !["ready", "not_found", "needs_document", "needs_product"].includes(data?.state) || !Number.isFinite(at)) {
      storage.removeItem(key);
      return null;
    }
    return { data, at };
  } catch {
    return null;
  }
}

export function writePaySubscriptionsCache(
  owner: PaySubscriptionsCacheOwner,
  target: PaySubscriptionsTarget,
  data: PayResult,
  storage: Store | null = store(),
) {
  const key = cacheKey(owner, target);
  if (!key || !storage) return;
  try { storage.setItem(key, JSON.stringify(data)); } catch { /* Sem espaço: a leitura continua funcionando sem persistir. */ }
}
