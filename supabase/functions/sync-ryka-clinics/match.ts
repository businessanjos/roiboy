// Escolha da clínica quando e-mail, telefone e documento do cliente apontam para
// mais de um cadastro no Clínica Ryka (ex.: cadastro antigo desativado + o real).

export type RykaClinic = Record<string, any>;

export function rykaClinicId(c: RykaClinic | null | undefined): string | null {
  const id = c?.clinic_id ?? c?.id ?? null;
  return id == null ? null : String(id);
}

/** 2 = ativa, 1 = situação não informada, 0 = inativa. */
export function clinicActiveRank(c: RykaClinic | null | undefined): number {
  const status = typeof c?.status === "string" ? c.status.trim().toLowerCase() : null;
  if (status) return status === "active" ? 2 : 0;
  if (typeof c?.is_active === "boolean") return c.is_active ? 2 : 0;
  return 1;
}

function time(v: unknown): number {
  if (!v) return 0;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : 0;
}

function digits(v: unknown): string {
  return String(v ?? "").replace(/\D/g, "");
}

export interface PickOptions {
  /** Último acesso conhecido da clínica (uso diário tem prioridade sobre a lista). */
  lastLoginOf?: (c: RykaClinic) => unknown;
  /** Força da chave que encontrou a clínica (e-mail 3, telefone 2, documento 1). */
  strengthOf?: (c: RykaClinic) => number;
  /** Clínica já vinculada ao cliente: mantida quando o resto empata. */
  currentClinicId?: string | null;
  /** Volume de uso recente, só para desempate. */
  activityOf?: (c: RykaClinic) => number;
  /** Documentos do cliente no ROY, usados só como desempate. */
  clientDocs?: unknown[];
}

/**
 * Ordem: ativa > já teve acesso > chave mais forte > acesso mais recente >
 * vínculo atual > mais uso > mesmo documento do cliente > cadastro mais antigo >
 * id (para o resultado nunca depender da ordem da API).
 */
export function pickBestClinic(candidates: RykaClinic[], opts: PickOptions = {}): RykaClinic | null {
  const list = (candidates || []).filter(Boolean);
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  const lastLogin = (c: RykaClinic) => time(opts.lastLoginOf ? opts.lastLoginOf(c) : c.last_login_at);
  const strength = (c: RykaClinic) => (opts.strengthOf ? opts.strengthOf(c) : 0);
  const current = (c: RykaClinic) => (opts.currentClinicId && rykaClinicId(c) === String(opts.currentClinicId) ? 1 : 0);
  const activity = (c: RykaClinic) => (opts.activityOf ? Number(opts.activityOf(c)) || 0 : 0);
  const docs = new Set((opts.clientDocs || []).map(digits).filter((d) => d.length >= 11));
  const docHit = (c: RykaClinic) => (docs.has(digits(c.cnpj)) || docs.has(digits(c.cpf)) ? 1 : 0);
  const steps: ((a: RykaClinic, b: RykaClinic) => number)[] = [
    (a, b) => clinicActiveRank(b) - clinicActiveRank(a),
    (a, b) => (lastLogin(b) ? 1 : 0) - (lastLogin(a) ? 1 : 0),
    (a, b) => strength(b) - strength(a),
    (a, b) => lastLogin(b) - lastLogin(a),
    (a, b) => current(b) - current(a),
    (a, b) => activity(b) - activity(a),
    (a, b) => docHit(b) - docHit(a),
    (a, b) => (time(a.created_at) || Infinity) - (time(b.created_at) || Infinity),
    (a, b) => String(rykaClinicId(a)).localeCompare(String(rykaClinicId(b))),
  ];
  return [...list].sort((a, b) => {
    for (const step of steps) { const d = step(a, b); if (d) return d; }
    return 0;
  })[0];
}

/** Índice chave → todos os cadastros com aquela chave (nunca sobrescreve). */
export function addToIndex(index: Map<string, RykaClinic[]>, key: string | null | undefined, c: RykaClinic) {
  if (!key) return;
  const list = index.get(key);
  if (list) list.push(c); else index.set(key, [c]);
}
