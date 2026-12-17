// Selection bias page (#selection-bias): which planets of the null population
// (no steam inflation) pass the transit criteria, and what that does to the
// mean radii on the two sides of the threshold.  Pure functions, no DOM.
// Data: scripts/export_selection_bias.py.

import { tTest, type TTest } from './errors';

export type BiasSample = 'P1' | 'P4' | 'P5';
export const BIAS_SAMPLES: readonly BiasSample[] = ['P1', 'P4', 'P5'];

export interface SelectionMeta {
  n: number;
  columns: string[];
  samples: BiasSample[];
  realisations: number;
  blocks: { sample: BiasSample; real: number; start: number; n: number }[];
  rsun_in_rearth: number;
  /** Absorbed flux of the Earth, W m⁻². */
  s_earth_abs: number;
  /** Usable fraction of the in-transit time, linear limb-darkening coefficient. */
  duty_cycle: number; ld_u: number;
  s_thresh: number;
  window: [number, number];
  provenance: { source: string; generator: string; export_date: string; snr: string };
}

export interface Population {
  meta: SelectionMeta;
  /**
   * R [R⊕], S_abs [W m⁻²], P [d], T14 [h], NSR [ppm √h, random + systematic], M [M⊕], R★ [R☉], L★ [L☉],
   * first transit t1 [P], limb-darkened over geometric depth LD, geometric depth k² [ppm].
   */
  R: Float32Array; S: Float32Array; P: Float32Array; T: Float32Array;
  nsr: Float32Array; M: Float32Array; Rs: Float32Array; L: Float32Array;
  t1: Float32Array; LD: Float32Array; ppm: Float32Array;
  /** Number of realisations pooled into one, if any. */
  pooled?: number;
}

export interface PooledMeta { n: number; columns: string[]; scale: Record<string, { lo: number; hi: number; log: boolean }>; blocks: SelectionMeta['blocks']; pooled: number }

/** Planets of 0.5 to 5 M⊕ of many realisations (uint16 columns), as one realisation. */
export function decodePooled(buf: ArrayBuffer, pm: PooledMeta, base: SelectionMeta): Population {
  const n = pm.n;
  if (buf.byteLength !== 2 * n * pm.columns.length) throw new Error('pooled population: unexpected size');
  const col = (name: string) => {
    const { lo, hi, log } = pm.scale[name], f = (log ? Math.log(hi / lo) : hi - lo) / 65535;
    return Float32Array.from(new Uint16Array(buf, 2 * n * pm.columns.indexOf(name), n), (v) => (log ? lo * Math.exp(v * f) : lo + v * f));
  };
  const R = col('R'), Rs = col('Rs');
  return {
    meta: { ...base, n, blocks: pm.blocks, realisations: 1 }, pooled: pm.pooled,
    R, Rs, S: col('S'), P: col('P'), T: col('T'), nsr: col('nsr'), t1: col('t1'), LD: col('LD'),
    L: col('L'), M: new Float32Array(n).fill(1),   // all inside the mass range
    ppm: R.map((r, i) => depthPpm(r, Rs[i], base.rsun_in_rearth)),
  };
}

export function decodePopulation(buf: ArrayBuffer, meta: SelectionMeta): Population {
  const n = meta.n;
  if (buf.byteLength !== 4 * n * meta.columns.length) throw new Error('selection population: unexpected size');
  const col = (name: string) => new Float32Array(buf, 4 * n * meta.columns.indexOf(name), n);
  const R = col('R'), Rs = col('Rs');
  const ppm = new Float32Array(n);
  for (let i = 0; i < n; i++) ppm[i] = depthPpm(R[i], Rs[i], meta.rsun_in_rearth);
  return { meta, R, S: col('S'), P: col('P'), T: col('T'), nsr: col('nsr'), M: col('M'), Rs, L: col('L'), t1: col('t1'), LD: col('LD'), ppm };
}

// ── Equations of the page ───────────────────────────────────────────────────
export const YEAR_D = 365.25;
export const depthPpm = (R: number, Rs: number, rsun: number) => 1e6 * (R / (Rs * rsun)) ** 2;
/** Transits in the observing time for a first transit after t1 periods (0 ≤ t1 < 1). */
export const nTransits = (years: number, P: number, t1: number) => Math.max(0, Math.floor((years * YEAR_D) / P - t1) + 1);
/** P ≤ T / nMin: at least nMin transits whatever the time of the first one. */
export const longEnough = (years: number, P: number, nMin: number) => nMin * P <= years * YEAR_D;
/** Detection S/N of the pipeline (measurement_uncertainties.detection_snr): limb-darkened depth, duty cycle eta. */
export const snr = (ppm: number, LD: number, nsr: number, n: number, T14: number, eta: number) => ((ppm * LD) / nsr) * Math.sqrt(eta * n * T14);
/** Smallest radius [R⊕] that passes the S/N cut: 0 without a threshold, infinite without any transit. */
export const rMinSnr = (Rs: number, LD: number, nsr: number, n: number, T14: number, q: number, m: Pick<SelectionMeta, 'rsun_in_rearth' | 'duty_cycle'>) =>
  (q <= 0 ? 0 : Rs * m.rsun_in_rearth * Math.sqrt((1e-6 * q * nsr) / (LD * Math.sqrt(m.duty_cycle * n * T14))));
/** Smallest radius [R⊕] that passes the depth cut. */
export const rMinDepth = (Rs: number, ppmMin: number, rsun: number) => Rs * rsun * Math.sqrt(1e-6 * ppmMin);

export interface Cuts {
  useSnr: boolean; snr: number;
  useDepth: boolean; ppm: number;
  years: number; nMin: number;
}
export interface Filters { mass: boolean; flux: boolean }

/** n: transits observed; enough: period short enough for the required number. */
export interface Planet { i: number; n: number; enough: boolean; snr: number; detected: boolean }

/** All planets of one realisation that pass the planet filters, with their detection status. */
export function evaluate(p: Population, samples: Record<BiasSample, boolean>, real: number, c: Cuts, f: Filters): Planet[] {
  const out: Planet[] = [];
  const [s0, s1] = p.meta.window;
  for (const b of p.meta.blocks) {
    if (b.real !== real || !samples[b.sample]) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      if (f.mass && (p.M[i] < 0.5 || p.M[i] > 5)) continue;
      if (f.flux && (p.S[i] < s0 || p.S[i] > s1)) continue;
      const n = nTransits(c.years, p.P[i], p.t1[i]), enough = longEnough(c.years, p.P[i], c.nMin);
      const x = snr(p.ppm[i], p.LD[i], p.nsr[i], n, p.T[i], p.meta.duty_cycle);
      const detected = enough && (!c.useSnr || x >= c.snr) && (!c.useDepth || p.ppm[i] >= c.ppm);
      out.push({ i, n, enough, snr: x, detected });
    }
  }
  return out;
}

export interface SideSummary {
  /** Transiting planets in the flux window. */
  transiting: number;
  /** … with enough transits, … of these above the S/N cut, … above the depth cut. */
  enough: number; passSnr: number; passDepth: number; detected: number;
  /** Medians over the planets with enough transits. */
  rStar: number; rMinSnr: number; rMinDepth: number;
  /** Mean radius with enough transits (no further cut) and of the detected planets. */
  meanAll: number; meanDet: number; seDet: number;
  /** Mean radius of all transiting planets, before the survey. */
  before: MeanSe;
}
export interface Summary { hot: SideSummary; cold: SideSummary; test: TTest | null }

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
  return s.length ? (s.length % 2 ? s[h] : 0.5 * (s[h - 1] + s[h])) : NaN;
};
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

export function summarise(p: Population, planets: Planet[], c: Cuts): Summary {
  const { s_thresh, window: [s0, s1], rsun_in_rearth: rsun } = p.meta;
  const side = (hot: boolean): SideSummary => {
    const all = planets.filter(({ i }) => (hot ? p.S[i] > s_thresh && p.S[i] <= s1 : p.S[i] >= s0 && p.S[i] <= s_thresh));
    const ok = all.filter((q) => q.enough);
    const det = all.filter((q) => q.detected).map((q) => p.R[q.i]);
    const m = mean(det);
    return {
      transiting: all.length, enough: ok.length,
      passSnr: ok.filter((q) => q.snr >= c.snr).length,
      passDepth: ok.filter((q) => p.ppm[q.i] >= c.ppm).length,
      detected: det.length,
      rStar: median(ok.map((q) => p.Rs[q.i])),
      rMinSnr: median(ok.map((q) => rMinSnr(p.Rs[q.i], p.LD[q.i], p.nsr[q.i], q.n, p.T[q.i], c.snr, p.meta))),
      rMinDepth: median(ok.map((q) => rMinDepth(p.Rs[q.i], c.ppm, rsun))),
      meanAll: mean(ok.map((q) => p.R[q.i])), meanDet: m,
      before: meanSe(all.map((q) => p.R[q.i])),
      seDet: det.length > 1 ? Math.sqrt(det.reduce((a, r) => a + (r - m) ** 2, 0) / (det.length - 1) / det.length) : NaN,
    };
  };
  const inWin = planets.filter((q) => q.detected && p.S[q.i] >= s0 && p.S[q.i] <= s1).map((q) => ({ S: p.S[q.i], y: p.R[q.i] }));
  return { hot: side(true), cold: side(false), test: tTest({ planets: inWin }, s_thresh, 'R') };
}

export interface LimitRatio { host: number; orbit: number; limit: number; depth: number }

/**
 * Cold-to-hot ratio of the radius limits (geometric means over the planets in the
 * test window with enough transits, all realisations): host and orbit factor of the
 * scaling relation, the full S/N limit for comparison, and the depth limit.
 */
export function limitRatio(p: Population, sample: BiasSample, years: number, nMin: number): LimitRatio {
  const { s_thresh, window: [s0, s1] } = p.meta;
  const sum = { hot: [0, 0, 0, 0, 0], cold: [0, 0, 0, 0, 0] };
  for (const b of p.meta.blocks) {
    if (b.sample !== sample) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      const n = nTransits(years, p.P[i], p.t1[i]), S = p.S[i];
      if (n < 1 || !longEnough(years, p.P[i], nMin) || S < s0 || S > s1) continue;
      const a = S > s_thresh ? sum.hot : sum.cold, r = Math.log(p.Rs[i]), noise = 0.5 * Math.log(p.nsr[i]);
      a[0] += 0.75 * r + 0.125 * Math.log(p.L[i]) + noise;
      a[1] -= 0.125 * Math.log(S);
      a[2] += r + noise - 0.5 * Math.log(p.LD[i]) - 0.25 * Math.log(n * p.T[i]);
      a[3] += r;
      a[4]++;
    }
  }
  const q = (k: number) => Math.exp(sum.cold[k] / sum.cold[4] - sum.hot[k] / sum.hot[4]);
  return { host: q(0), orbit: q(1), limit: q(2), depth: q(3) };
}

// ── Before and after the survey ─────────────────────────────────────────────
/** Radii of the pure-silicate planets with 0.5 and 5 M⊕, the mass range of the test. */
export const R_ROCKY: readonly [number, number] = [0.87, 1.664];
const LN = Math.log(R_ROCKY[1] / R_ROCKY[0]);
/** Radius distribution of the occurrence model below the radius valley, the same for every star and orbit. */
export const fRocky = (r: number) => 1 / (r * LN);
export const MEAN_ROCKY = (R_ROCKY[1] - R_ROCKY[0]) / LN;

export interface SidePair { hot: number; cold: number }
export interface SideCurves { hot: number[]; cold: number[] }
export const R_GRID = Array.from({ length: 101 }, (_, k) => R_ROCKY[0] + ((R_ROCKY[1] - R_ROCKY[0]) * k) / 100);
export const R_BINS = Array.from({ length: 7 }, (_, k) => R_ROCKY[0] + ((R_ROCKY[1] - R_ROCKY[0]) * k) / 6);

/** Number of entries ≤ x in a sorted array. */
function countBelow(s: number[], x: number): number {
  let a = 0, b = s.length;
  while (a < b) { const c = (a + b) >> 1; if (s[c] <= x) a = c + 1; else b = c; }
  return a;
}

/**
 * C(R) on R_GRID for both sides: fraction of the stars and orbits with enough
 * transits whose radius limit lies below R.  The simulated planets serve as
 * tracers of stars and orbits, whatever their own radius.
 */
export function completeness(p: Population, samples: Record<BiasSample, boolean>, c: Cuts): SideCurves {
  const { s_thresh, window: [s0, s1], rsun_in_rearth: rsun } = p.meta;
  const hot: number[] = [], cold: number[] = [];
  for (const b of p.meta.blocks) {
    if (!samples[b.sample]) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      const n = nTransits(c.years, p.P[i], p.t1[i]), S = p.S[i];
      if (!longEnough(c.years, p.P[i], c.nMin) || S < s0 || S > s1) continue;
      (S > s_thresh ? hot : cold).push(Math.max(
        c.useSnr ? rMinSnr(p.Rs[i], p.LD[i], p.nsr[i], n, p.T[i], c.snr, p.meta) : 0,
        c.useDepth ? rMinDepth(p.Rs[i], c.ppm, rsun) : 0));
    }
  }
  const curve = (v: number[]) => { v.sort((a, b) => a - b); return R_GRID.map((r) => (v.length ? countBelow(v, r) / v.length : NaN)); };
  return { hot: curve(hot), cold: curve(cold) };
}

/** Mean radius and density f C / ∫ f C on R_GRID (trapezoidal rule). */
export function surveyed(C: number[]): { mean: number; density: number[] } {
  const d = R_GRID[1] - R_GRID[0];
  let s = 0, sr = 0;
  R_GRID.forEach((r, k) => { const v = fRocky(r) * C[k] * d * (k === 0 || k === R_GRID.length - 1 ? 0.5 : 1); s += v; sr += v * r; });
  return { mean: s ? sr / s : NaN, density: R_GRID.map((r, k) => (s ? (fRocky(r) * C[k]) / s : 0)) };
}

/** ΔR after the survey for identical f(R) on both sides. */
export function expectedDelta(p: Population, samples: Record<BiasSample, boolean>, c: Cuts): number {
  const C = completeness(p, samples, c);
  return surveyed(C.hot).mean - surveyed(C.cold).mean;
}

export interface SimSide { n: number; mean: number; se: number; hist: number[] }
/** Simulated planets with 0.5 to 5 M⊕ in the test window, all realisations together. */
export function simulated(p: Population, samples: Record<BiasSample, boolean>, c: Cuts) {
  const v = { before: { hot: [] as number[], cold: [] as number[] }, after: { hot: [] as number[], cold: [] as number[] } };
  for (let k = 0; k < p.meta.realisations; k++) for (const q of evaluate(p, samples, k, c, { mass: true, flux: true })) {
    const side = p.S[q.i] > p.meta.s_thresh ? 'hot' : 'cold';
    v.before[side].push(p.R[q.i]);
    if (q.detected) v.after[side].push(p.R[q.i]);
  }
  const w = R_BINS[1] - R_BINS[0];
  const one = (R: number[]): SimSide => {
    const mu = mean(R), hist = new Array<number>(R_BINS.length - 1).fill(0);
    for (const r of R) hist[Math.min(hist.length - 1, Math.max(0, Math.floor((r - R_BINS[0]) / w)))] += 1 / (R.length * w);
    return { n: R.length, mean: mu, se: R.length > 1 ? Math.sqrt(R.reduce((a, r) => a + (r - mu) ** 2, 0) / (R.length - 1) / R.length) : NaN, hist };
  };
  return { before: { hot: one(v.before.hot), cold: one(v.before.cold) }, after: { hot: one(v.after.hot), cold: one(v.after.cold) } };
}

/** Planets of 0.5 to 5 M⊕ in the test window, all samples and realisations. */
export function testPlanets(p: Population, c: Cuts): { S: number; R: number; detected: boolean }[] {
  const on = { P1: true, P4: true, P5: true };
  return Array.from({ length: p.meta.realisations }, (_, k) => evaluate(p, on, k, c, { mass: true, flux: true }))
    .flat().map((q) => ({ S: p.S[q.i], R: p.R[q.i], detected: q.detected }));
}

export interface MeanSe { n: number; mean: number; se: number }
export function meanSe(v: number[]): MeanSe {
  const mu = mean(v);
  return { n: v.length, mean: mu, se: v.length > 1 ? Math.sqrt(v.reduce((a, r) => a + (r - mu) ** 2, 0) / (v.length - 1) / v.length) : NaN };
}

/** The same planets with other flux limits for the two sides; a lower limit of 0 becomes the smallest flux present. */
export function withWindow(p: Population, lo: number, hi: number): Population {
  let min = Infinity;
  if (lo <= 0) for (const S of p.S) if (S < min) min = S;
  return { ...p, meta: { ...p.meta, window: [lo > 0 ? lo : min, hi] } };
}

export interface FluxTrend {
  hi: number; lo: number;
  /** Stars and orbits with enough transits, and their share of all transiting ones. */
  n: number; share: number;
  /** Median stellar radius and radius limit; geometric means of the host and orbit factor of the scaling relation. */
  rStar: number; limit: number; host: number; orbit: number;
  /** Mean radius of the detected planets for f(R) ∝ 1/R. */
  mean: number;
}
/**
 * Mean detected radius per flux range from the radius limits alone.  A star and orbit
 * with limit x (clipped to Ra…Rb) contributes ∫ₓ R f dR ∝ Rb − x to the numerator and
 * ∫ₓ f dR ∝ ln(Rb/x) to the denominator.  Ranges without planets or detections give NaN.
 */
export function fluxTrend(p: Population, samples: Record<BiasSample, boolean>, c: Cuts, edges: number[]): FluxTrend[] {
  const rsun = p.meta.rsun_in_rearth, [Ra, Rb] = R_ROCKY;
  const acc = edges.slice(1).map(() => ({ all: 0, num: 0, den: 0, lnH: 0, lnO: 0, rs: [] as number[], lim: [] as number[] }));
  for (const b of p.meta.blocks) {
    if (!samples[b.sample]) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      const S = p.S[i];
      if (S > edges[0] || S <= edges[edges.length - 1]) continue;
      const a = acc[edges.findIndex((e, k) => k > 0 && S > e) - 1], n = nTransits(c.years, p.P[i], p.t1[i]);
      a.all++;
      if (!longEnough(c.years, p.P[i], c.nMin)) continue;
      const lim = Math.max(c.useSnr ? rMinSnr(p.Rs[i], p.LD[i], p.nsr[i], n, p.T[i], c.snr, p.meta) : 0, c.useDepth ? rMinDepth(p.Rs[i], c.ppm, rsun) : 0);
      const x = Math.min(Math.max(lim, Ra), Rb);
      a.num += Rb - x; a.den += Math.log(Rb / x);
      a.lnH += 0.75 * Math.log(p.Rs[i]) + 0.125 * Math.log(p.L[i]) + 0.5 * Math.log(p.nsr[i]);
      a.lnO -= 0.125 * Math.log(S);
      a.rs.push(p.Rs[i]); a.lim.push(lim);
    }
  }
  return acc.map((a, k) => {
    const n = a.rs.length;
    return { hi: edges[k], lo: edges[k + 1], n, share: n / a.all, rStar: median(a.rs), limit: median(a.lim), host: Math.exp(a.lnH / n), orbit: Math.exp(a.lnO / n), mean: a.den > 0 ? a.num / a.den : NaN };
  });
}

export interface FluxBin { hi: number; lo: number; population: MeanSe; detected: MeanSe }
/**
 * Mean radii in 30 flux bins over the flux window, logarithmic, from hot to cold.
 * The threshold is a bin edge, so no bin mixes the two sides; the bins are shared
 * between the sides such that their widths are nearly equal (11 hot and 19 cold
 * bins of 0.078 and 0.076 dex for 10 to 2000 W m⁻²).
 */
export function fluxBins(p: Population, planets: Planet[], total = 30): FluxBin[] {
  const { s_thresh: st, window: [s0, s1] } = p.meta;
  const nHot = Math.min(total - 1, Math.max(1, Math.round((total * Math.log(s1 / st)) / Math.log(s1 / s0)))), nCold = total - nHot;
  const edges = [
    ...Array.from({ length: nHot }, (_, k) => s1 * (st / s1) ** (k / nHot)),
    ...Array.from({ length: nCold + 1 }, (_, k) => st * (s0 / st) ** (k / nCold)),
  ];
  const all = edges.slice(1).map(() => [] as number[]), det = edges.slice(1).map(() => [] as number[]);
  const wHot = Math.log(s1 / st) / nHot, wCold = Math.log(st / s0) / nCold;
  for (const q of planets) {
    const S = p.S[q.i];
    if (S < s0 || S > s1) continue;
    const k = S > st ? Math.min(nHot - 1, Math.floor(Math.log(s1 / S) / wHot)) : nHot + Math.min(nCold - 1, Math.floor(Math.log(st / S) / wCold));
    all[k].push(p.R[q.i]);
    if (q.detected) det[k].push(p.R[q.i]);
  }
  return all.map((v, k) => ({ hi: edges[k], lo: edges[k + 1], population: meanSe(v), detected: meanSe(det[k]) }));
}

// ── Worked example: one planet around one host ──────────────────────────────
export interface Host { name: string; note: string; R: number; M: number; Teff: number; nsr: number }
/** Round values close to the medians of the population's hosts. */
export const HOSTS: readonly Host[] = [
  { name: 'M dwarf', note: 'typical P4 host', R: 0.51, M: 0.54, Teff: 3650, nsr: 552 },
  { name: 'Sun', note: 'with the median P5 noise', R: 1, M: 1, Teff: 5778, nsr: 129 },
  { name: 'Large G star', note: 'typical P5 host', R: 1.46, M: 1.2, Teff: 5900, nsr: 129 },
];

/**
 * Period, mean number of transits T/P, central-transit duration and both radius limits at flux S
 * (circular orbit, b = 0, k ≪ 1).
 */
export function limitsAt(h: Host, S: number, c: Cuts, meta: Pick<SelectionMeta, 's_earth_abs' | 'rsun_in_rearth' | 'duty_cycle' | 'ld_u'>) {
  const L = h.R ** 2 * (h.Teff / 5778) ** 4;
  const a = Math.sqrt((L * meta.s_earth_abs) / S);                // au
  const P = YEAR_D * Math.sqrt(a ** 3 / h.M);
  const n = (c.years * YEAR_D) / P;
  const T14 = (24 * P / Math.PI) * Math.asin(h.R / (a * 215.032));
  return { P, n, T14, rSnr: n >= c.nMin ? rMinSnr(h.R, 1 / (1 - meta.ld_u / 3), h.nsr, n, T14, c.snr, meta) : null, rDepth: rMinDepth(h.R, c.ppm, meta.rsun_in_rearth) };
}

// ── The S/N limit written out with all parameters ───────────────────────────
/** S/N limit [R⊕] for the Sun, 129 ppm √h, 280 W m⁻², 4 yr, S/N ≥ 7.1 and b = 0. */
export const R_REF = 1.1;
const teff = (R: number, L: number) => 5778 * (L / R ** 2) ** 0.25;
/** Approximation for many transits, a circular orbit and k ≪ 1. */
export const rMinApprox = (R: number, Teff: number, nsr: number, S: number, years: number, q: number) =>
  R_REF * R * Math.sqrt(Teff / 5778) * Math.sqrt(nsr / 129) * (S / 280) ** -0.125 * (years / 4) ** -0.25 * Math.sqrt(q / 7.1);
/** Lowest absorbed flux [W m⁻²] at which nMin transits fit into the observing time. */
export const sMinTransits = (R: number, Teff: number, M: number, years: number, nMin: number) =>
  238 * R ** 2 * (Teff / 5778) ** 4 * M ** (-2 / 3) * (nMin / years) ** (4 / 3);

export interface LimitFactors { rStar: number; teff: number; nsr: number; flux: number; product: number; full: number }
/** Factors by which each parameter changes the S/N limit from the hot to the cold side (geometric means). */
export function limitFactors(p: Population, samples: Record<BiasSample, boolean>, years: number, nMin: number): LimitFactors {
  const { s_thresh, window: [s0, s1] } = p.meta;
  const hot = [0, 0, 0, 0, 0, 0], cold = [0, 0, 0, 0, 0, 0];
  for (const b of p.meta.blocks) {
    if (!samples[b.sample]) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      const n = nTransits(years, p.P[i], p.t1[i]), S = p.S[i];
      if (n < 1 || !longEnough(years, p.P[i], nMin) || S < s0 || S > s1) continue;
      const a = S > s_thresh ? hot : cold, r = Math.log(p.Rs[i]), ns = 0.5 * Math.log(p.nsr[i]);
      a[0] += r; a[1] += 0.5 * Math.log(teff(p.Rs[i], p.L[i])); a[2] += ns; a[3] -= 0.125 * Math.log(S);
      a[4] += r + ns - 0.5 * Math.log(p.LD[i]) - 0.25 * Math.log(n * p.T[i]); a[5]++;
    }
  }
  const f = [0, 1, 2, 3, 4].map((k) => Math.exp(cold[k] / cold[5] - hot[k] / hot[5]));
  return { rStar: f[0], teff: f[1], nsr: f[2], flux: f[3], product: f[0] * f[1] * f[2] * f[3], full: f[4] };
}

// ── Loading ─────────────────────────────────────────────────────────────────
async function fetchBytes(url: string, size: number): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`population: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // a server may already have removed the gzip layer (Content-Encoding)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && bytes.length !== size) {
    return new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return bytes.buffer as ArrayBuffer;
}
export const fetchPopulation = async (url: string, meta: SelectionMeta) =>
  decodePopulation(await fetchBytes(url, 4 * meta.n * meta.columns.length), meta);
export const fetchPooled = async (url: string, pm: PooledMeta, base: SelectionMeta) =>
  decodePooled(await fetchBytes(url, 2 * pm.n * pm.columns.length), pm, base);
