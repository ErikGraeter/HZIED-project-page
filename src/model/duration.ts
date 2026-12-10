// HZIED significance vs observing time, from the manuscript's Results Monte Carlo
// (publication/figures/results/hzied_results_simulations.py, exported by
// scripts/export_mission_duration.py).  Z = Φ⁻¹(1 − p) of the one-sided Welch
// t-test per realisation; Z_90 is the value exceeded in 90 % of the realisations.

export type Observable = 'radius' | 'density';
export type Schedule = 'one_field' | 'three_fields';
export type Scenario = 'mission_goal' | 'optimistic' | 'pessimistic';

export interface DurationSeries {
  schedule: Schedule; variant: string; observable: Observable; scenario: Scenario;
  times: number[];
  Z90: number[]; Z90_low: number[]; Z90_high: number[]; Z50: number[];
  n_planets: number[]; n_cold: number[]; n_hot: number[];
  /** Z of every realisation at every time; null = no valid test (counts as p = 1). */
  z: (number | null)[][];
}

export interface DurationData {
  schema: number;
  provenance: { source: string; script: string; created_utc: string; hzied_commit: string | null; hzied_uncommitted_science_files: boolean };
  config: {
    n_realisations: number; samples: string[]; S_thresh: number; wrr: number; f_rgh: number; inflation: string;
    use_dl21: boolean; depth_min_ppm: number; M_min: number; M_max: number; non_grazing: boolean;
  };
  series: DurationSeries[];
}

export const SCENARIOS: Scenario[] = ['mission_goal', 'optimistic', 'pessimistic'];
export const SCENARIO_LABEL: Record<Scenario, string> = { mission_goal: 'Mission goal', optimistic: 'Optimistic', pessimistic: 'Pessimistic' };
// Okabe–Ito hues of the manuscript figures, lightened for the dark page
export const SCENARIO_COLOR: Record<Scenario, string> = { mission_goal: '#2FC193', optimistic: '#4BA8EA', pessimistic: '#F08A4B' };
export const SCENARIO_DASH: Record<Scenario, string | undefined> = { mission_goal: undefined, optimistic: '7 4', pessimistic: '2 3' };

export const SCENARIO_DEF: Record<Scenario, { R: string; S: string; M: string }> = {
  mission_goal: { R: 'flat 3 %', S: 'flat 5 %', M: 'flat 10 %' },
  optimistic:   { R: 'per planet, BOL noise, G = 1, σ_R★/R★ = 2 %', S: 'Gaia luminosity, 2 % floor', M: 'RV, σ_RV = 0.5 m/s, N_RV = 1000' },
  pessimistic:  { R: 'per planet, EOL noise, G(k,b), σ_R★/R★ = 2 %', S: 'PLATO stellar requirements', M: 'RV, σ_RV = 1 m/s, N_RV = 100' },
};

/** Significance levels offered for the power view (one-sided). */
export const LEVELS = [
  { key: 'p05', z: 1.6449, label: 'p < 0.05', short: '1.64σ' },
  { key: 'z3',  z: 3,      label: '3σ',       short: '3σ' },
  { key: 'z5',  z: 5,      label: '5σ',       short: '5σ' },
] as const;
export type LevelKey = (typeof LEVELS)[number]['key'];

export function findSeries(d: DurationData, schedule: Schedule, observable: Observable, scenario: Scenario): DurationSeries | undefined {
  return d.series.find((s) => s.schedule === schedule && s.observable === observable && s.scenario === scenario);
}

/** Fraction of realisations with Z ≥ zLevel and its binomial standard error. */
export function power(zs: (number | null)[], zLevel: number): { p: number; se: number } {
  const n = zs.length;
  if (!n) return { p: NaN, se: NaN };
  const k = zs.filter((z) => z !== null && z >= zLevel).length;
  const p = k / n;
  return { p, se: Math.sqrt((p * (1 - p)) / n) };
}

/** First observing time at which the power reaches `target` (null if never). */
export function firstTimeReaching(s: DurationSeries, zLevel: number, target = 0.9): number | null {
  for (let i = 0; i < s.times.length; i++) if (power(s.z[i], zLevel).p >= target) return s.times[i];
  return null;
}
