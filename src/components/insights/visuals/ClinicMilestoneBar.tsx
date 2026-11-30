import type { CSSProperties } from 'react';
import { Check, Flag, Trophy } from 'lucide-react';
import { CLINIC_MILESTONES, clinicMilestoneProgress } from '@/lib/insights/clinicMilestones';
import { insightPaletteColors } from '@/lib/insights/paletteColors';
import type { ColorPalette } from '../visual-builder/types';

interface Props {
  count: number | null;
  loading: boolean;
  stale: boolean;
  palette?: ColorPalette;
  blur?: boolean;
}

export function ClinicMilestoneBar({ count, loading, stale, palette, blur }: Props) {
  const progress = count === null ? null : clinicMilestoneProgress(count);
  const finalMilestone = CLINIC_MILESTONES[CLINIC_MILESTONES.length - 1];
  return (
    <section aria-label="Conquistas do Programa Clínica Ryka" className="clinic-milestones shrink-0 border-t border-border pt-2"
      style={{ '--clinic-accent': insightPaletteColors(palette)[0] } as CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Trophy className="h-4 w-4 shrink-0 text-[var(--clinic-accent)]" aria-hidden="true" />
          <span className="font-semibold text-foreground">Programa Clínica Ryka</span>
          <span className={`tabular-nums text-muted-foreground ${blur ? 'blur-md select-none' : ''}`}>
            {count !== null ? `${count.toLocaleString('pt-BR')} clínicas ativas` : loading ? 'Carregando clínicas…' : 'Contagem indisponível'}
          </span>
        </div>
        {progress && <span className={`text-muted-foreground ${blur ? 'blur-md select-none' : ''}`}>
          {progress.next ? `Faltam ${progress.remaining.toLocaleString('pt-BR')} para ${progress.next.toLocaleString('pt-BR')}` : `${finalMilestone.toLocaleString('pt-BR')} clínicas conquistadas`}
          {stale && ' · Última leitura'}
        </span>}
      </div>
      <div className={`relative mt-1 ${blur ? 'blur-md select-none' : ''}`}>
        <div role="progressbar" aria-label="Progresso pelos marcos de clínicas ativas" aria-valuemin={0} aria-valuemax={finalMilestone}
          aria-valuenow={count === null ? undefined : Math.min(count, finalMilestone)} aria-valuetext={count === null ? 'Contagem indisponível' : `${count} clínicas ativas`}
          className="absolute left-0 right-0 top-2 h-2 rounded-full bg-muted">
          {progress && <div className="h-full rounded-full bg-[var(--clinic-accent)] motion-safe:transition-[width] motion-safe:duration-700" style={{ width: `${progress.percent}%` }} />}
        </div>
        <ol className="relative grid grid-cols-7">
          {CLINIC_MILESTONES.map((goal, index) => {
            const reached = count !== null && count >= goal;
            const Icon = reached ? Check : index === CLINIC_MILESTONES.length - 1 ? Trophy : Flag;
            return <li key={goal} className="flex flex-col items-end gap-0.5">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 border-background ${reached ? 'bg-background text-[var(--clinic-accent)]' : 'bg-background text-muted-foreground'}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className={`text-xs font-semibold tabular-nums ${reached ? 'text-[var(--clinic-accent)]' : 'text-muted-foreground'}`}>{goal.toLocaleString('pt-BR')}</span>
              <span className="sr-only">{reached ? 'Marco atingido' : 'Próximo marco'}</span>
            </li>;
          })}
        </ol>
      </div>
    </section>
  );
}