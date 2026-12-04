// Regra da aba "Cancelados" da lista de clientes.
// - Contrato cancelado ou dispensado sempre coloca o cliente na aba.
// - Contrato apenas encerrado (chegou ao fim) só coloca o cliente na aba
//   quando ele não tem nenhum contrato em andamento; quem encerrou um produto
//   e segue com outro contrato vigente continua só nas abas dele.

export const CLOSED_TAB_STATUSES = ["cancelled", "dismissed", "ended"] as const;
const CANCELLED_STATUSES = new Set(["cancelled", "dismissed"]);
export const ONGOING_CONTRACT_STATUSES = ["active", "scheduled", "pending", "paused", "suspended"] as const;
const ONGOING = new Set<string>(ONGOING_CONTRACT_STATUSES);

export interface ContractStatusRow {
  client_id: string;
  status: string;
}

/** True quando o filtro pedido é exatamente o da aba Cancelados. */
export function isClosedTabFilter(contractFilter: string): boolean {
  const parts = contractFilter.split(",").map((s) => s.trim()).filter(Boolean);
  return (
    parts.length === CLOSED_TAB_STATUSES.length &&
    CLOSED_TAB_STATUSES.every((s) => parts.includes(s))
  );
}

export function pickClosedTabClientIds(rows: ContractStatusRow[]): string[] {
  const cancelled = new Set<string>();
  const ended = new Set<string>();
  const ongoing = new Set<string>();
  for (const row of rows) {
    if (!row?.client_id) continue;
    if (CANCELLED_STATUSES.has(row.status)) cancelled.add(row.client_id);
    else if (row.status === "ended") ended.add(row.client_id);
    else if (ONGOING.has(row.status)) ongoing.add(row.client_id);
  }
  const result = new Set<string>(cancelled);
  for (const id of ended) if (!ongoing.has(id)) result.add(id);
  return [...result];
}
