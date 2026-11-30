export const CLINIC_MILESTONES = [10, 50, 70, 100, 200, 300, 500] as const;

/** Equal milestone segments; interpolate within the current segment, not a linear 0–500 scale. */
export function clinicMilestoneProgress(count: number) {
  const current = Math.max(0, Math.floor(count));
  const nextIndex = CLINIC_MILESTONES.findIndex(goal => current < goal);
  if (nextIndex < 0) return { percent: 100, next: null, remaining: 0 };
  const previous = nextIndex === 0 ? 0 : CLINIC_MILESTONES[nextIndex - 1];
  const next = CLINIC_MILESTONES[nextIndex];
  return {
    percent: ((nextIndex + (current - previous) / (next - previous)) / CLINIC_MILESTONES.length) * 100,
    next,
    remaining: next - current,
  };
}