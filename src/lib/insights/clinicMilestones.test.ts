import { describe, expect, it } from 'vitest';
import { CLINIC_MILESTONES, clinicMilestoneProgress } from './clinicMilestones';

describe('marcos de clínicas ativas', () => {
  it('usa os marcos de 10, 100, 500 e mil clínicas', () => {
    expect([...CLINIC_MILESTONES]).toEqual([10, 100, 500, 1000]);
  });
  it.each([[10, 25, 100], [100, 50, 500], [500, 75, 1000], [1000, 100, null]])(
    'atinge o marco de %i sem antecipar o seguinte', (count, percent, next) => {
      expect(clinicMilestoneProgress(count)).toMatchObject({ percent, next });
    },
  );
  it('com 19 ativas faltam 81 para cem', () => {
    expect(clinicMilestoneProgress(19)).toEqual({ percent: 27.500000000000004, next: 100, remaining: 81 });
  });
  it('sem clínicas não conclui marcos e acima de mil não ultrapassa a barra', () => {
    expect(clinicMilestoneProgress(0)).toEqual({ percent: 0, next: 10, remaining: 10 });
    expect(clinicMilestoneProgress(1100)).toEqual({ percent: 100, next: null, remaining: 0 });
  });
});