import { supabase } from "@/integrations/supabase/client";
import { fetchInBatches } from "./fetchInBatches";
import { attachTaskRelations, collectRelationIds, toIdMap, type TaskRelationRow } from "./taskRelations";

const BATCH = 100;

const DEAL_SELECT =
  "id, title, client_id, lead_id, contact_name, contact_phone, stage_id, " +
  "stage:deal_stages(id, name, color), client:clients(id, full_name, phone_e164), lead:leads(id, full_name, phone)";

type Row = { id: string };

/** Lê por id, em lotes, com as permissões de quem está logado. */
async function byIds(table: string, select: string, ids: string[]): Promise<Row[]> {
  if (ids.length === 0) return [];
  return fetchInBatches<Row>(ids, BATCH, async (batchIds) => {
    const { data, error } = await (supabase.from(table as any) as any).select(select).in("id", batchIds);
    return { data: data as Row[] | null, error };
  });
}

/**
 * Completa as tarefas com cliente, negócio, lead, responsável e tipo de
 * atividade. Cada vínculo é lido uma vez por id (as tarefas repetem muito o
 * mesmo negócio), o que é bem mais leve do que embutir tudo na consulta das
 * tarefas — ali cada linha passava de novo pelas regras de acesso dos negócios.
 */
export async function withTaskRelations<T extends TaskRelationRow>(rows: T[]) {
  if (rows.length === 0) return [];
  const ids = collectRelationIds(rows);
  const [clients, deals, leads, users, activityTypes] = await Promise.all([
    byIds("clients", "id, full_name", ids.clientIds),
    byIds("deals", DEAL_SELECT, ids.dealIds),
    byIds("leads", "id, full_name", ids.leadIds),
    byIds("users", "id, name, avatar_url, is_active", ids.userIds),
    byIds("activity_types", "id, name, color, sector_id", ids.activityTypeIds),
  ]);
  return attachTaskRelations(rows, {
    clients: toIdMap(clients),
    deals: toIdMap(deals),
    leads: toIdMap(leads),
    users: toIdMap(users),
    activityTypes: toIdMap(activityTypes),
  });
}
