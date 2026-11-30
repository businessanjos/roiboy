import { describe, expect, it } from 'vitest';
import { CLINIC_MILESTONES, clinicMilestoneProgress } from './clinicMilestones';

describe('marcos de clínicas ativas', () => {
  it('usa os sete marcos de 10 a 500 clínicas', () => {
    expect([...CLINIC_MILESTONES]).toEqual([10, 50, 70, 100, 200, 300, 500]);
  });
  it.each([[10, 50], [50, 70], [70, 100], [100, 200], [200, 300], [300, 500], [500, null]])(
    'atinge o marco de %i sem antecipar o seguinte', (count, next) => {
      const progress = clinicMilestoneProgress(count);
      const index = CLINIC_MILESTONES.indexOf(count as 10 | 50 | 70 | 100 | 200 | 300 | 500);
      expect(progress.percent).toBeCloseTo(((index + 1) / CLINIC_MILESTONES.length) * 100);
      expect(progress.next).toBe(next);
    },
  );
  it('com 19 ativas faltam 31 para cinquenta', () => {
    expect(clinicMilestoneProgress(19)).toEqual({ percent: 17.5, next: 50, remaining: 31 });
  });
  it('sem clínicas não conclui marcos e acima de quinhentas não ultrapassa a barra', () => {
    expect(clinicMilestoneProgress(0)).toEqual({ percent: 0, next: 10, remaining: 10 });
    expect(clinicMilestoneProgress(600)).toEqual({ percent: 100, next: null, remaining: 0 });
  });
});