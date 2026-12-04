import { format, isValid, parse } from "date-fns";

/** Digitação de datas no padrão ROY (dd/mm/aaaa), usada pelo campo de data e pelo calendário. */

/** Aplica a máscara dd/mm/aaaa enquanto a pessoa digita (aceita só números ou já com barras). */
export function maskDateText(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Data completa e real (dd/mm/aaaa, entre 1900 e 2100); qualquer outra coisa é indefinida. */
export function parseDateText(value: string): Date | undefined {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return undefined;
  const date = parse(value, "dd/MM/yyyy", new Date());
  if (!isValid(date) || format(date, "dd/MM/yyyy") !== value) return undefined;
  const year = date.getFullYear();
  return year >= 1900 && year <= 2100 ? date : undefined;
}

/** Ao sair do campo, completa o ano de dois dígitos (27/10/89 → 27/10/1989; 05/01/27 → 05/01/2027). */
export function completeDateText(value: string, now: Date = new Date()): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(value);
  if (!m) return value;
  const yy = Number(m[3]);
  const limit = (now.getFullYear() % 100) + 10;
  const century = Math.floor(now.getFullYear() / 100) * 100;
  const year = yy <= limit ? century + yy : century - 100 + yy;
  return `${m[1]}/${m[2]}/${year}`;
}

export function formatDateText(date?: Date | null): string {
  return date && isValid(date) ? format(date, "dd/MM/yyyy") : "";
}
