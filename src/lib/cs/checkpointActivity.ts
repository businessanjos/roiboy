import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";

interface ConversationActivity {
  id?: string;
  is_group?: boolean;
  client_id: string | null;
  sector_id: string | null;
  last_message_at: string | null;
}

interface GroupLink { conversation_id: string; client_id: string; source: string }

export function latestCheckpointInteraction(...dates: (string | null | undefined)[]): string | null {
  const valid = dates.filter((date): date is string => Boolean(date) && Number.isFinite(Date.parse(date ?? "")));
  return valid.reduce<string | null>((latest, date) => !latest || Date.parse(date) > Date.parse(latest) ? date : latest, null);
}

export function csConversationActivity(rows: ConversationActivity[], links: GroupLink[] = []): Map<string, string> {
  const result = new Map<string, string>();
  for (const row of rows) {
    if (row.sector_id !== "operacoes") continue;
    const groupLinks = row.is_group ? links.filter(link => link.conversation_id === row.id) : [];
    const clientIds = row.is_group
      ? groupLinks.filter(link => link.source === "manual" || groupLinks.length <= 5).map(link => link.client_id)
      : row.client_id ? [row.client_id] : [];
    for (const id of clientIds) {
      const latest = latestCheckpointInteraction(result.get(id), row.last_message_at);
      if (latest) result.set(id, latest);
    }
  }
  return result;
}

/** Account/RLS-scoped CS conversations; shared by the client record and Checkpoints. */
export async function fetchCsCheckpointActivity(accountId: string, clientId?: string) {
  const [conversations, groups] = await Promise.all([
    fetchAllRows<ConversationActivity>((from, to) => supabase.from("zapp_conversations")
      .select("id, client_id, sector_id, last_message_at, is_group")
      .eq("account_id", accountId)
      .eq("sector_id", "operacoes")
      .order("id")
      .range(from, to)),
    fetchAllRows<GroupLink>((from, to) => supabase.from("zapp_group_clients")
      .select("conversation_id, client_id, source")
      .eq("account_id", accountId)
      .order("id")
      .range(from, to)),
  ]);
  if (conversations.error) throw conversations.error;
  if (groups.error) throw groups.error;
  const activity = csConversationActivity(conversations.data, groups.data);
  if (!clientId) return activity;
  const last = activity.get(clientId);
  return last ? new Map([[clientId, last]]) : new Map<string, string>();
}