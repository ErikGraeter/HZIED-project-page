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
  s_thresh: number;
  window: [number, number];
  provenance: { source: string; generator: string; export_date: string; max_rel_depth_residual: number };
}

export interface Population {
  meta: SelectionMeta;
  /** R [R⊕], S_abs [W m⁻²], P [d], T14 [h], NSR [ppm √h], M [M⊕], R★ [R☉], L★ [L☉], depth [ppm]. */
  R: Float32Array; S: Float32Array; P: Float32Array; T: Float32Array;
  nsr: Float32Array; M: Float32Array; Rs: Float32Array; L: Float32Array; ppm: Float32Array;
}

export function decodePopulation(buf: ArrayBuffer, meta: SelectionMeta): Population {
  const n = meta.n;
  if (buf.byteLength !== 4 * n * meta.columns.length) throw new Error('selection population: unexpected size');
  const col = (name: string) => new Float32Array(buf, 4 * n * meta.columns.indexOf(name), n);
  const R = col('R'), Rs = col('Rs');
  const ppm = new Float32Array(n);
  for (let i = 0; i < n; i++) ppm[i] = depthPpm(R[i], Rs[i], meta.rsun_in_rearth);
  return { meta, R, S: col('S'), P: col('P'), T: col('T'), nsr: col('nsr'), M: col('M'), Rs, L: col('L'), ppm };
}

// ── Equations of the page ───────────────────────────────────────────────────
export const YEAR_D = 365.25;
export const depthPpm = (R: number, Rs: number, rsun: number) => 1e6 * (R / (Rs * rsun)) ** 2;
export const nTransits = (years: number, P: number) => Math.floor((years * YEAR_D) / P);
export const snr = (ppm: number, nsr: number, n: number, T14: number) => (ppm / nsr) * Math.sqrt(n * T14);
/** Smallest radius [R⊕] that passes the S/N cut. */
export const rMinSnr = (Rs: number, nsr: number, n: number, T14: number, q: number, rsun: number) =>
  Rs * rsun * Math.sqrt((1e-6 * q * nsr) / Math.sqrt(n * T14));
/** Smallest radius [R⊕] that passes the depth cut. */
export const rMinDepth = (Rs: number, ppmMin: number, rsun: number) => Rs * rsun * Math.sqrt(1e-6 * ppmMin);

export interface Cuts {
  useSnr: boolean; snr: number;
  useDepth: boolean; ppm: number;
  years: number; nMin: number;
}
export interface Filters { mass: boolean; flux: boolean }

export interface Planet { i: number; n: number; snr: number; detected: boolean }

/** All planets of one realisation that pass the planet filters, with their detection status. */
export function evaluate(p: Population, samples: Record<BiasSample, boolean>, real: number, c: Cuts, f: Filters): Planet[] {
  const out: Planet[] = [];
  const [s0, s1] = p.meta.window;
  for (const b of p.meta.blocks) {
    if (b.real !== real || !samples[b.sample]) continue;
    for (let i = b.start; i < b.start + b.n; i++) {
      if (f.mass && (p.M[i] < 0.5 || p.M[i] > 5)) continue;
      if (f.flux && (p.S[i] < s0 || p.S[i] > s1)) continue;
      const n = nTransits(c.years, p.P[i]);
      const x = snr(p.ppm[i], p.nsr[i], n, p.T[i]);
      const detected = n >= c.nMin && (!c.useSnr || x >= c.snr) && (!c.useDepth || p.ppm[i] >= c.ppm);
      out.push({ i, n, snr: x, detected });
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
    const ok = all.filter((q) => q.n >= c.nMin);
    const det = all.filter((q) => q.detected).map((q) => p.R[q.i]);
    const m = mean(det);
    return {
      transiting: all.length, enough: ok.length,
      passSnr: ok.filter((q) => q.snr >= c.snr).length,
      passDepth: ok.filter((q) => p.ppm[q.i] >= c.ppm).length,
      detected: det.length,
      rStar: median(ok.map((q) => p.Rs[q.i])),
      rMinSnr: median(ok.map((q) => rMinSnr(p.Rs[q.i], p.nsr[q.i], q.n, p.T[q.i], c.snr, rsun))),
      rMinDepth: median(ok.map((q) => rMinDepth(p.Rs[q.i], c.ppm, rsun))),
      meanAll: mean(ok.map((q) => p.R[q.i])), meanDet: m,
      seDet: det.length > 1 ? Math.sqrt(det.reduce((a, r) => a + (r - m) ** 2, 0) / (det.length - 1) / det.length) : NaN,
    };
  };
  const inWin = planets.filter((q) => q.detected && p.S[q.i] >= s0 && p.S[q.i] <= s1).map((q) => ({ S: p.S[q.i], y: p.R[q.i] }));
  return { hot: side(true), cold: side(false), test: tTest({ planets: inWin }, s_thresh, 'R') };
}

/** ΔR = ⟨R⟩hot − ⟨R⟩cold averaged over all realisations. */
export function meanDelta(p: Population, samples: Record<BiasSample, boolean>, c: Cuts): number {
  const d: number[] = [];
  for (let k = 0; k < p.meta.realisations; k++) {
    const s = summarise(p, evaluate(p, samples, k, c, { mass: false, flux: true }), c);
    d.push(s.hot.meanDet - s.cold.meanDet);
  }
  return mean(d);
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
      const n = nTransits(years, p.P[i]), S = p.S[i];
      if (n < nMin || S < s0 || S > s1) continue;
      const a = S > s_thresh ? sum.hot : sum.cold, r = Math.log(p.Rs[i]), noise = 0.5 * Math.log(p.nsr[i]);
      a[0] += 0.75 * r + 0.125 * Math.log(p.L[i]) + noise;
      a[1] -= 0.125 * Math.log(S);
      a[2] += r + noise - 0.25 * Math.log(n * p.T[i]);
      a[3] += r;
      a[4]++;
    }
  }
  const q = (k: number) => Math.exp(sum.cold[k] / sum.cold[4] - sum.hot[k] / sum.hot[4]);
  return { host: q(0), orbit: q(1), limit: q(2), depth: q(3) };
}

// ── Before and after the survey ─────────────────────────────────────────────
export interface SidePair { hot: number; cold: number }
export interface SideCurves { hot: number[]; cold: number[] }
export interface Stage { before: SidePair; after: SidePair; histBefore: SideCurves; histAfter: SideCurves }
export interface BeforeAfterResult {
  /** C(R) on R_GRID: fraction of the stars and orbits with enough transits whose limit lies below R. */
  completeness: SideCurves;
  /** Both sides get the radii of all transiting planets in the window; stars, orbits and noise are unchanged. */
  control: Stage;
  /** The radii of the population. */
  simulated: Stage;
  seBefore: SidePair;
}
export const R_GRID = Array.from({ length: 56 }, (_, k) => 0.75 + 0.05 * k);
export const R_BINS = Array.from({ length: 12 }, (_, k) => 0.75 + 0.25 * k);

/** Number of entries ≤ x in a sorted array. */
function countBelow(s: number[], x: number): number {
  let a = 0, b = s.length;
  while (a < b) { const c = (a + b) >> 1; if (s[c] <= x) a = c + 1; else b = c; }
  return a;
}

/** Mean and normalised histogram of radii with weights. */
function weighted(R: number[], w: (r: number, k: number) => number) {
  const h = new Array<number>(R_BINS.length - 1).fill(0);
  let sw = 0, swr = 0;
  R.forEach((r, k) => {
    const v = w(r, k);
    sw += v; swr += v * r;
    h[Math.min(h.length - 1, Math.max(0, Math.floor((r - R_BINS[0]) / 0.25)))] += v;
  });
  return { mean: sw ? swr / sw : NaN, hist: h.map((v) => (sw ? v / sw / 0.25 : 0)) };
}

/** Radius distributions of the test window before and after the survey, all realisations together. */
export function beforeAfter(p: Population, samples: Record<BiasSample, boolean>, c: Cuts): BeforeAfterResult {
  const rsun = p.meta.rsun_in_rearth, flux = { mass: false, flux: true };
  const side = { hot: { R: [] as number[], det: [] as number[], lim: [] as number[] }, cold: { R: [] as number[], det: [] as number[], lim: [] as number[] } };
  for (let k = 0; k < p.meta.realisations; k++) for (const q of evaluate(p, samples, k, c, flux)) {
    const o = p.S[q.i] > p.meta.s_thresh ? side.hot : side.cold;
    o.R.push(p.R[q.i]); o.det.push(q.detected ? 1 : 0);
    if (q.n >= c.nMin) o.lim.push(Math.max(
      c.useSnr ? rMinSnr(p.Rs[q.i], p.nsr[q.i], q.n, p.T[q.i], c.snr, rsun) : 0,
      c.useDepth ? rMinDepth(p.Rs[q.i], c.ppm, rsun) : 0));
  }
  const all = [...side.hot.R, ...side.cold.R];
  const one = (o: typeof side.hot) => {
    const lim = o.lim.sort((a, b) => a - b);
    const C = (r: number) => (lim.length ? countBelow(lim, r) / lim.length : NaN);
    const mu = mean(o.R);
    return {
      C: R_GRID.map(C),
      cb: weighted(all, () => 1), ca: weighted(all, (r) => C(r) || 0),
      sb: weighted(o.R, () => 1), sa: weighted(o.R, (_, k) => o.det[k]),
      se: Math.sqrt(o.R.reduce((a, r) => a + (r - mu) ** 2, 0) / (o.R.length - 1) / o.R.length),
    };
  };
  const h = one(side.hot), k = one(side.cold);
  const stage = (b: 'cb' | 'sb', a: 'ca' | 'sa'): Stage => ({
    before: { hot: h[b].mean, cold: k[b].mean }, after: { hot: h[a].mean, cold: k[a].mean },
    histBefore: { hot: h[b].hist, cold: k[b].hist }, histAfter: { hot: h[a].hist, cold: k[a].hist },
  });
  return { completeness: { hot: h.C, cold: k.C }, control: stage('cb', 'ca'), simulated: stage('sb', 'sa'), seBefore: { hot: h.se, cold: k.se } };
}

// ── Worked example: one planet around one host ──────────────────────────────
export interface Host { name: string; note: string; R: number; M: number; Teff: number; nsr: number }
/** Round values close to the medians of the population's hosts. */
export const HOSTS: readonly Host[] = [
  { name: 'M dwarf', note: 'typical P4 host', R: 0.51, M: 0.54, Teff: 3650, nsr: 549 },
  { name: 'Sun', note: 'with the median P5 noise', R: 1, M: 1, Teff: 5778, nsr: 127 },
  { name: 'Large G star', note: 'typical P5 host', R: 1.46, M: 1.2, Teff: 5900, nsr: 127 },
];

/** Period, transits, central-transit duration and both radius limits at flux S (circular orbit, b = 0, k ≪ 1). */
export function limitsAt(h: Host, S: number, c: Cuts, meta: Pick<SelectionMeta, 's_earth_abs' | 'rsun_in_rearth'>) {
  const L = h.R ** 2 * (h.Teff / 5778) ** 4;
  const a = Math.sqrt((L * meta.s_earth_abs) / S);                // au
  const P = YEAR_D * Math.sqrt(a ** 3 / h.M);
  const n = nTransits(c.years, P);
  const T14 = (24 * P / Math.PI) * Math.asin(h.R / (a * 215.032));
  return { P, n, T14, rSnr: n >= c.nMin ? rMinSnr(h.R, h.nsr, n, T14, c.snr, meta.rsun_in_rearth) : null, rDepth: rMinDepth(h.R, c.ppm, meta.rsun_in_rearth) };
}

// ── Loading ─────────────────────────────────────────────────────────────────
export async function fetchPopulation(url: string, meta: SelectionMeta): Promise<Population> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`population: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // a server may already have removed the gzip layer (Content-Encoding)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && bytes.length !== 4 * meta.n * meta.columns.length) {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodePopulation(await new Response(stream).arrayBuffer(), meta);
  }
  return decodePopulation(bytes.buffer as ArrayBuffer, meta);
}
