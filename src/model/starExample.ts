// Worked example of the selection-bias page: one star with 100 planets drawn by
// Bioverse (scripts/export_star_example.py).

import raw from '../data/star_example.json';
import { R_ROCKY, YEAR_D, meanSe, rMinApprox, rMinDepth, type MeanSe } from './selection';

export type ExampleCut = 'snr' | 'depth';
export interface ExampleStar { sample: string; R: number; M: number; Teff: number; L: number; nsr: number; V: number | null; distance_pc: number | null }
interface Draw { S: number[]; R: number[]; P: number[]; t1: number[] }
export interface StarExampleData { star: ExampleStar; years: number; n_large: number; large: Record<string, { dR: number; se: number }>; many: { S: number[]; R: number[]; three: number[] }; draws: Draw[] }

export const EXAMPLE = raw as StarExampleData;
export const EXAMPLE_FLUX: readonly [number, number] = [1e4, 10];
export const EXAMPLE_WINDOW: readonly [number, number] = [2000, 20];
export const EXAMPLE_SNR = 7.1, EXAMPLE_PPM = 50, S_SPLIT = 280;

/** Smallest detectable radius [R⊕] around the example star: equation (5) or (4). */
export const exampleLimit = (cut: ExampleCut, S: number, rsun: number) => {
  const s = EXAMPLE.star;
  return cut === 'snr' ? rMinApprox(s.R, s.Teff, s.nsr, S, EXAMPLE.years, EXAMPLE_SNR) : rMinDepth(s.R, EXAMPLE_PPM, rsun);
};
/** Flux of the orbit with P = T/2; colder planets never show a third transit. */
export const exampleLastFlux = () => {
  const { L, M } = EXAMPLE.star;
  return (238 * L) / (M * (EXAMPLE.years / 2) ** 2) ** (2 / 3);
};

export interface ExamplePlanet { S: number; R: number; P: number; threeTransits: boolean; detected: boolean; inWindow: boolean }
/** Planets of one draw: found if the third transit t1 + 2P falls into the survey and R is above the limit. */
export function examplePlanets(draw: number, cut: ExampleCut, rsun: number): ExamplePlanet[] {
  const d = EXAMPLE.draws[draw];
  return d.S.map((S, k) => {
    const threeTransits = (d.t1[k] + 2) * d.P[k] <= EXAMPLE.years * YEAR_D;
    return { S, R: d.R[k], P: d.P[k], threeTransits, detected: threeTransits && d.R[k] >= exampleLimit(cut, S, rsun), inWindow: S <= EXAMPLE_WINDOW[0] && S >= EXAMPLE_WINDOW[1] };
  });
}
/** Mean radius of the planets that count, on the hot and the cold side of 280 W m⁻². */
export function exampleMeans(planets: ExamplePlanet[], window: boolean, survey: boolean): { hot: MeanSe; cold: MeanSe } {
  const v = planets.filter((p) => (!window || p.inWindow) && (!survey || p.detected));
  return { hot: meanSe(v.filter((p) => p.S > S_SPLIT).map((p) => p.R)), cold: meanSe(v.filter((p) => p.S <= S_SPLIT).map((p) => p.R)) };
}

/**
 * Normalised radius [R⊕], equations (E1) and (E2): the rank of a planet between the limit and the largest radius of the
 * test, for radii distributed as 1/R, mapped back to the full range.  Without a HZIED it follows the distribution from
 * before the survey at every flux.
 */
export const normalisedRadius = (R: number, limit: number) => {
  const [lo, hi] = R_ROCKY, a = Math.max(limit, lo);
  return lo * (hi / lo) ** (Math.log(R / a) / Math.log(hi / a));
};
export interface CorrectedPlanet { S: number; R: number; norm: number }
/** Detected planets of the large sample; `inflation` enlarges every hot planet before the survey. */
export function correctedPlanets(cut: ExampleCut, rsun: number, inflation = 0): CorrectedPlanet[] {
  const { S, R, three } = EXAMPLE.many, out: CorrectedPlanet[] = [];
  for (let k = 0; k < S.length; k++) {
    const r = R[k] * (S[k] > S_SPLIT ? 1 + inflation : 1), limit = exampleLimit(cut, S[k], rsun);
    if (three[k] && r >= limit) out.push({ S: S[k], R: r, norm: normalisedRadius(r, limit) });
  }
  return out;
}
