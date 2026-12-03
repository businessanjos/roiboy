/**
 * Dados ligados às tarefas (cliente, negócio, lead, responsável e tipo de
 * atividade) montados no navegador a partir de leituras por id, em vez de
 * virem embutidos na consulta das tarefas. Funções puras, sem rede.
 */
export interface TaskRelationRow {
  id: string;
  client_id?: string | null;
  deal_id?: string | null;
  lead_id?: string | null;
  assigned_to?: string | null;
  activity_type_id?: string | null;
}

export interface TaskRelationIds {
  clientIds: string[];
  dealIds: string[];
  leadIds: string[];
  userIds: string[];
  activityTypeIds: string[];
}

type WithId = { id: string };

export interface TaskRelationMaps {
  clients: Map<string, WithId>;
  deals: Map<string, WithId>;
  leads: Map<string, WithId>;
  users: Map<string, WithId>;
  activityTypes: Map<string, WithId>;
}

const distinct = (values: (string | null | undefined)[]) =>
  Array.from(new Set(values.filter((v): v is string => !!v)));

/** Ids distintos de cada vínculo presentes nas linhas. */
export function collectRelationIds(rows: TaskRelationRow[]): TaskRelationIds {
  return {
    clientIds: distinct(rows.map((r) => r.client_id)),
    dealIds: distinct(rows.map((r) => r.deal_id)),
    leadIds: distinct(rows.map((r) => r.lead_id)),
    userIds: distinct(rows.map((r) => r.assigned_to)),
    activityTypeIds: distinct(rows.map((r) => r.activity_type_id)),
  };
}

export const toIdMap = <T extends WithId>(rows: T[] | null | undefined) =>
  new Map((rows || []).map((r) => [r.id, r] as const));

/**
 * Devolve as tarefas com os vínculos no mesmo formato usado pela tela. Um
 * vínculo que quem consulta não pode ver (ou que não existe mais) fica nulo,
 * como acontecia quando vinha embutido.
 */
export function attachTaskRelations<T extends TaskRelationRow>(rows: T[], maps: TaskRelationMaps) {
  const pick = (map: Map<string, WithId>, id: string | null | undefined) => (id ? map.get(id) ?? null : null);
  return rows.map((row) => ({
    ...row,
    clients: pick(maps.clients, row.client_id),
    deals: pick(maps.deals, row.deal_id),
    leads: pick(maps.leads, row.lead_id),
    assigned_user: pick(maps.users, row.assigned_to),
    activity_type: pick(maps.activityTypes, row.activity_type_id),
  }));
}

/** Junta os blocos já carregados, sem repetir tarefa quando a lista andou entre uma leitura e outra. */
export function mergeTaskPages<T extends { id: string }>(pages: { rows: T[] }[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) {
    for (const row of page.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
  }
  return out;
}

/**
 * Rolagem automática: o que fazer quando o fim da lista aparece na tela.
 * - "reveal": ainda há tarefas já carregadas para mostrar;
 * - "fetch": tudo mostrado e ainda existe histórico para buscar;
 * - "pause": várias buscas seguidas sem a pessoa rolar (filtro com poucos
 *   resultados) — para de buscar sozinho e oferece continuar;
 * - "none": não há mais nada.
 */
export const MAX_AUTO_FETCHES_WITHOUT_SCROLL = 3;
export function nextAutoLoadStep(i: {
  shown: number;
  loaded: number;
  hasMore: boolean;
  fetchesWithoutScroll: number;
}): "reveal" | "fetch" | "pause" | "none" {
  if (i.shown < i.loaded) return "reveal";
  if (!i.hasMore) return "none";
  return i.fetchesWithoutScroll >= MAX_AUTO_FETCHES_WITHOUT_SCROLL ? "pause" : "fetch";
}
