/** Funções (team_roles) que pertencem ao time de CS/CX; usado só para montar listas de pessoas. */
export function isCsTeamRoleName(name: string | null | undefined): boolean {
  const role = (name ?? "").trim();
  return /^(CS|CX)(\s|$)/i.test(role) || /supervisor\s+cx|customer/i.test(role) || /^consultora?$/i.test(role);
}
