import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/integrations/supabase/client";
import type { PayResult } from "@/lib/rykaPay";
import { readPaySubscriptionsCache, writePaySubscriptionsCache } from "@/lib/sales/paySubscriptionsCache";

export function useRykaPaySubscriptions(target: { dealId?: string; clientId?: string }, active = true, keepRead = false) {
  const { currentUser } = useCurrentUser();
  const owner = { accountId: currentUser?.account_id, userId: currentUser?.id };
  const cached = useMemo(
    () => keepRead ? readPaySubscriptionsCache(
      { accountId: currentUser?.account_id, userId: currentUser?.id },
      { dealId: target.dealId, clientId: target.clientId },
    ) : null,
    [keepRead, currentUser?.account_id, currentUser?.id, target.dealId, target.clientId],
  );

  return useQuery<PayResult>({
    queryKey: ["rykapay-subscriptions", currentUser?.account_id, currentUser?.id, target.dealId, target.clientId, keepRead ? "kept" : "live"],
    enabled: Boolean(active && currentUser && (target.dealId || target.clientId)),
    initialData: () => cached?.data,
    initialDataUpdatedAt: cached?.at,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.functions.invoke("rykapay-read", { body: target, signal });
      if (error) {
        let message = "Não foi possível consultar o RykaPay. Tente novamente.";
        if (error instanceof FunctionsHttpError) {
          const details = await error.context.json().catch(() => null);
          if (typeof details?.error === "string") message = details.error;
        }
        throw new Error(message);
      }
      if (!data || !Array.isArray(data.subscriptions)) throw new Error("Resposta de assinaturas indisponível.");
      if (keepRead) writePaySubscriptionsCache(owner, target, data as PayResult);
      return data as PayResult;
    },
    // Na aba do card, a primeira leitura fica no navegador e só Atualizar consulta de novo.
    staleTime: keepRead ? Infinity : 10000,
    gcTime: keepRead ? Infinity : 0,
    refetchInterval: keepRead ? false : query => query.state.data?.state === "needs_document" || query.state.data?.state === "needs_product" ? false : 30000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: keepRead ? false : "always",
    refetchOnMount: !keepRead,
    refetchOnReconnect: !keepRead,
    retry: false,
  });
}
