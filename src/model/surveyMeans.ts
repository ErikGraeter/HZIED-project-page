// Mean radii of 1000 simulated PLATO surveys before and after the normalisation
// (scripts/export_survey_means.py).

import raw from '../data/survey_means.json';

export type SurveySample = 'P4' | 'P5' | 'all';
export type SurveyRadius = 'R' | 'norm';
interface Side { n: number[]; mean: number[]; sd: number }
interface Block { hot: Side; cold: Side; bins: { S: number; mean: number; se: number }[] }
export interface SurveyMeansData { n_surveys: number; years: number; samples: Record<SurveySample, Record<'null' | 'hzied', Record<SurveyRadius, Block>>> }
export const SURVEYS = raw as SurveyMeansData;

export interface SideTotal { n: number; mean: number; se: number; each: number[] }
export interface SurveyTotals { hot: SideTotal; cold: SideTotal; delta: number; se: number; scatter: number }
/** Means over all planets of the first `count` surveys; `scatter` is the standard deviation of hot − cold between surveys. */
export function surveyTotals(sample: SurveySample, hzied: boolean, radius: SurveyRadius, count: number): SurveyTotals {
  const b = SURVEYS.samples[sample][hzied ? 'hzied' : 'null'][radius];
  const side = (s: Side): SideTotal => {
    let n = 0, sum = 0;
    const each: number[] = [];
    for (let k = 0; k < count; k++) { n += s.n[k]; sum += s.n[k] * s.mean[k]; if (s.n[k]) each.push(s.mean[k]); }
    return { n, mean: sum / n, se: s.sd / Math.sqrt(n), each };
  };
  const hot = side(b.hot), cold = side(b.cold), d: number[] = [];
  for (let k = 0; k < SURVEYS.n_surveys; k++) if (b.hot.n[k] && b.cold.n[k]) d.push(b.hot.mean[k] - b.cold.mean[k]);
  const m = d.reduce((a, x) => a + x, 0) / d.length;
  return { hot, cold, delta: hot.mean - cold.mean, se: Math.hypot(hot.se, cold.se), scatter: Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / (d.length - 1)) };
}
