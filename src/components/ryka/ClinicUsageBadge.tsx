import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { clinicUsageLevel, daysSince, formatLastAccess, inUseByActivity, lastUseAt, type ClinicUsageLevel } from "@/lib/ryka/clinicUsage";
import { cn } from "@/lib/utils";

const STYLE: Record<Exclude<ClinicUsageLevel, "sem_acesso">, { cls: string; dot: string }> = {
  em_uso: { cls: "text-success-strong bg-success-soft dark:bg-success/30 dark:text-success", dot: "bg-success" },
  atencao: { cls: "text-warning-strong bg-warning-soft dark:bg-warning/30 dark:text-warning", dot: "bg-warning" },
  parada: { cls: "text-danger-strong bg-danger-soft dark:bg-danger/30 dark:text-danger", dot: "bg-danger" },
  sem_uso: { cls: "text-info-strong bg-info-soft dark:bg-info/30 dark:text-info-foreground", dot: "bg-info" },
};

/** Uso do Clínica Ryka na lista de clientes: cor pelo tempo sem uso (login ou movimentação) e o último acesso exato ao passar o mouse. */
export function ClinicUsageBadge({ lastLoginAt, activeAt = null }: { lastLoginAt: string | null; activeAt?: string | null }) {
  const level = clinicUsageLevel({ hasAccess: true, lastLoginAt, activeAt });
  if (level === "sem_acesso") return null;
  const byActivity = inUseByActivity({ lastLoginAt, activeAt });
  const days = daysSince(lastUseAt({ lastLoginAt, activeAt }));
  const label = level === "sem_uso" ? "Sem uso" : level === "em_uso" ? "Em uso" : `Há ${days} dias`;
  const exact = formatLastAccess(lastLoginAt);
  const detail = byActivity ? "Agenda ou leads movimentados nos últimos 30 dias" : level === "sem_uso" ? "Acesso liberado, mas ninguém entrou ainda" : level === "parada" ? "Mais de 1 mês sem ninguém acessar" : level === "atencao" ? "Mais de 15 dias sem ninguém acessar" : days === 0 ? "Acessou hoje" : `Acessou há ${days} ${days === 1 ? "dia" : "dias"}`;
  return <TooltipProvider><Tooltip>
    <TooltipTrigger asChild><span tabIndex={0} className={cn("inline-flex cursor-default items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", STYLE[level].cls)}><span className={cn("h-1.5 w-1.5 rounded-full", STYLE[level].dot)} />{label}</span></TooltipTrigger>
    <TooltipContent><p className="text-xs font-medium">{exact ? `Último acesso: ${exact}` : byActivity ? "Sem login registrado no Clínica Ryka" : "Nunca acessou o Clínica Ryka"}</p><p className="text-xs text-muted-foreground">{detail}</p></TooltipContent>
  </Tooltip></TooltipProvider>;
}
