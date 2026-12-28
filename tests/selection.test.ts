// Selection bias page: export decoding and detection criteria, checked against
// an independent numpy evaluation of the same population (5-realisation means).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import pooledJson from '../src/data/selection_bias_pooled_meta.json';
import reference from './selection_reference.json';
import { EXAMPLE, correctedPlanets, normalisedRadius, exampleLastFlux, exampleLimit, exampleMeans, examplePlanets } from '../src/model/starExample';
import { SURVEYS, surveyTotals } from '../src/model/surveyMeans';
import metaJson from '../src/data/selection_bias_meta.json';
import { HOSTS, MEAN_ROCKY, R_ROCKY, decodePooled, decodePopulation, evaluate, expectedDelta, fluxBins, fluxTrend, limitFactors, limitRatio, limitsAt, rMinApprox, sMinTransits, meanSe, simulated, summarise, testPlanets, surveyed, withWindow, R_GRID, type Cuts, type PooledMeta, type SelectionMeta } from '../src/model/selection';

const meta = metaJson as unknown as SelectionMeta;
const raw = gunzipSync(readFileSync(new URL('../src/data/selection_bias.bin.gz', import.meta.url)));
const pop = decodePopulation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, meta);
const pooledMeta = pooledJson as unknown as PooledMeta;
const zp = gunzipSync(readFileSync(new URL('../src/data/selection_bias_pooled.bin.gz', import.meta.url)));
const big = decodePooled(zp.buffer.slice(zp.byteOffset, zp.byteOffset + zp.byteLength) as ArrayBuffer, pooledMeta, meta);
const ALL = { P1: true, P4: true, P5: true }, P5 = { P1: false, P4: false, P5: true }, P4 = { P1: false, P4: true, P5: false };
const cuts = (years: number, o: Partial<Cuts> = {}): Cuts => ({ useSnr: false, snr: 7.1, useDepth: false, ppm: 50, years, nMin: 3, ...o });

/** ΔR of the simulated planets of all masses, averaged over the realisations. */
const meanDelta = (samples: typeof ALL, c: Cuts) => [0, 1, 2, 3, 4].reduce((a, k) => {
  const s = summarise(pop, evaluate(pop, samples, k, c, { mass: false, flux: true }), c);
  return a + (s.hot.meanDet - s.cold.meanDet) / 5;
}, 0);

describe('selection bias', () => {
  it('gives the S/N and transit number of the pipeline (detection_snr)', () => {
    const q = evaluate(pop, P5, 0, cuts(reference.years), { mass: false, flux: false }).slice(0, reference.snr.length);
    q.forEach((x, k) => { expect(x.n).toBe(reference.N_tr[k]); expect(x.snr / reference.snr[k]).toBeCloseTo(1, 5); });
  });
  it('reproduces the numpy counts and mean radii', () => {
    const c = cuts(4, { useSnr: true });
    let hot = 0, cold = 0;
    for (let k = 0; k < 5; k++) {
      const s = summarise(pop, evaluate(pop, ALL, k, c, { mass: false, flux: false }), c);
      hot += s.hot.detected / 5; cold += s.cold.detected / 5;
    }
    expect(hot).toBeCloseTo(574.8, 6);
    expect(cold).toBeCloseTo(97.0, 6);
  });
  it('reproduces the radius differences of both criteria', () => {
    expect(meanDelta(ALL, cuts(4))).toBeCloseTo(0.0312, 3);
    expect(meanDelta(ALL, cuts(4, { useSnr: true }))).toBeCloseTo(0.1009, 3);
    expect(meanDelta(ALL, cuts(4, { useDepth: true }))).toBeCloseTo(0.1725, 3);
    expect(meanDelta(P4, cuts(4, { useSnr: true }))).toBeCloseTo(-0.1407, 3);
    expect(meanDelta(P5, cuts(16.5, { useSnr: true }))).toBeCloseTo(-0.1223, 3);
  });
  it('gives each planet the radius limit that its own cut implies', () => {
    const c = cuts(4, { useSnr: true, useDepth: true });
    for (const q of evaluate(pop, ALL, 0, c, { mass: false, flux: false }).slice(0, 3000)) {
      if (!q.enough) { expect(q.detected).toBe(false); continue; }
      const rs = pop.R[q.i] * Math.sqrt(c.snr / q.snr), rd = pop.R[q.i] * Math.sqrt(c.ppm / pop.ppm[q.i]);
      expect(q.detected).toBe(pop.R[q.i] >= Math.max(rs, rd));
    }
  });
  it('splits the cold-to-hot ratio of the limits into host and orbit', () => {
    const p5 = limitRatio(pop, 'P5', 4, 3), p4 = limitRatio(pop, 'P4', 4, 3);
    expect([p5.host, p5.orbit, p5.limit, p5.depth].map((v) => +v.toFixed(3))).toEqual([0.609, 1.237, 0.743, 0.656]);
    expect([p4.host, p4.orbit, p4.limit, p4.depth].map((v) => +v.toFixed(3))).toEqual([1.007, 1.33, 1.338, 1.004]);
  });
  it('has the same radii on both sides before the survey', () => {
    const { before } = simulated(pop, ALL, cuts(4));
    expect(before.hot.mean).toBeCloseTo(1.217, 3);
    expect(before.cold.mean).toBeCloseTo(1.223, 3);
    for (const s of [before.hot, before.cold]) expect(Math.abs(s.mean - MEAN_ROCKY)).toBeLessThan(2 * s.se);
    for (let i = 0; i < pop.meta.n; i++) if (pop.M[i] >= 0.5 && pop.M[i] <= 5) {
      expect(pop.R[i]).toBeGreaterThan(R_ROCKY[0] - 0.001); expect(pop.R[i]).toBeLessThan(R_ROCKY[1] + 0.001);
    }
  });
  it('shows no step at the threshold before the survey', () => {
    const q = testPlanets(pop, cuts(4));
    const h = meanSe(q.filter((x) => x.S > 280).map((x) => x.R)), k = meanSe(q.filter((x) => x.S <= 280).map((x) => x.R));
    expect([h.n, k.n]).toEqual([1382, 598]);
    expect(Math.abs(h.mean - k.mean)).toBeLessThan(Math.hypot(h.se, k.se));
  });
  it('keeps every planet when all criteria are zero', () => {
    const none = cuts(4, { useSnr: true, snr: 0, useDepth: true, ppm: 0, nMin: 0 });
    expect(testPlanets(pop, none).every((q) => q.detected)).toBe(true);
    expect(expectedDelta(pop, ALL, none)).toBeCloseTo(0, 10);
    // the transit requirement alone removes planets, but no radius preferentially
    const three = cuts(4, { useSnr: true, snr: 0, useDepth: true, ppm: 0 });
    expect(testPlanets(pop, three).filter((q) => q.detected).length).toBe(1423);
    expect(expectedDelta(pop, ALL, three)).toBeCloseTo(0, 10);
    expect(Number.isFinite(expectedDelta(pop, ALL, cuts(4, { useSnr: true, nMin: 0 })))).toBe(true);
  });
  it('agrees with the calculation when 100 realisations are pooled', () => {
    for (const [set, c] of [[ALL, cuts(4, { useSnr: true })], [P4, cuts(4, { useSnr: true })], [P5, cuts(4, { useDepth: true })], [ALL, cuts(16.5, { useSnr: true })]] as const) {
      const s = summarise(big, evaluate(big, set, 0, c, { mass: true, flux: true }), c);
      const dPop = s.hot.before.mean - s.cold.before.mean, dDet = s.hot.meanDet - s.cold.meanDet, e = expectedDelta(big, set, c);
      expect(Math.abs(dPop)).toBeLessThan(3 * Math.hypot(s.hot.before.se, s.cold.before.se));
      expect(Math.abs(dDet - e)).toBeLessThan(3 * Math.hypot(s.hot.seDet, s.cold.seDet) + 0.003);
    }
  });
  it('splits the two sides into 30 flux bins without mixing them', () => {
    const c = cuts(4, { useSnr: true }), q = evaluate(pop, ALL, 0, c, { mass: true, flux: false });
    const bins = fluxBins(pop, q), s = summarise(pop, q, c);
    expect(bins).toHaveLength(30);
    expect(bins[10].lo).toBeCloseTo(280, 9); expect(bins[29].lo).toBeCloseTo(10, 9);
    const join = (from: number, to: number, key: 'population' | 'detected') => {
      const b = bins.slice(from, to).map((x) => x[key]).filter((x) => x.n), n = b.reduce((a, x) => a + x.n, 0);
      return [n, b.reduce((a, x) => a + x.n * x.mean, 0) / n];
    };
    expect(join(0, 11, 'population')[0]).toBe(s.hot.transiting); expect(join(11, 30, 'detected')[0]).toBe(s.cold.detected);
    expect(join(0, 11, 'detected')[1]).toBeCloseTo(s.hot.meanDet, 9); expect(join(11, 30, 'population')[1]).toBeCloseTo(s.cold.before.mean, 9);
  });
  it('accepts other flux limits', () => {
    const wide = withWindow(pop, 0, 2e6), c = cuts(4, { useSnr: true });
    const q = evaluate(wide, ALL, 0, c, { mass: true, flux: true }), s = summarise(wide, q, c), bins = fluxBins(wide, q);
    expect(q.length).toBe(evaluate(pop, ALL, 0, c, { mass: true, flux: false }).length);
    expect(s.hot.transiting + s.cold.transiting).toBe(q.length);
    expect(bins).toHaveLength(30);
    expect(bins.reduce((a, b) => a + b.population.n, 0)).toBe(q.length);
    expect(bins.some((b) => Math.abs(b.lo - 280) < 1e-9)).toBe(true);
  });
  it('predicts the detected mean radius in every flux range', () => {
    const edges = [1e6, 3e5, 1e5, 3e4, 1e4, 3000, 1000, 500, 280, 140, 70, 30, 10];
    for (const c of [cuts(4, { useSnr: true }), cuts(4, { useDepth: true }), cuts(16.5, { useSnr: true })]) {
      const t = fluxTrend(big, ALL, c, edges), q = evaluate(big, ALL, 0, c, { mass: true, flux: false }).filter((x) => x.detected);
      t.forEach((b) => {
        const m = meanSe(q.filter((x) => big.S[x.i] <= b.hi && big.S[x.i] > b.lo).map((x) => big.R[x.i]));
        expect(Math.abs(m.mean - b.mean)).toBeLessThan(3 * m.se + 0.012);
      });
      // the same formula over one side gives the mean of that side
      const side = fluxTrend(big, ALL, c, [2000, 280, 10 - 1e-9]);
      expect(side[0].mean - side[1].mean).toBeCloseTo(expectedDelta(big, ALL, c), 3);
    }
  });
  it('turns identical radii into different means', () => {
    const s = { useSnr: true }, d = { useDepth: true };
    expect(surveyed(R_GRID.map(() => 0.4)).mean).toBeCloseTo(MEAN_ROCKY, 4);
    for (const [set, c, want] of [[P4, cuts(4), 0], [P4, cuts(4, s), -0.0283], [P4, cuts(4, d), 0], [P5, cuts(4, s), 0.0135], [P5, cuts(16.5, s), -0.0152], [P5, cuts(4, d), 0.0668], [ALL, cuts(4, s), -0.0051], [ALL, cuts(4, d), 0.0434]] as const)
      expect(Math.abs(expectedDelta(big, set, c) - want)).toBeLessThan(0.0015);
  });
  it('writes the S/N limit out with all parameters', () => {
    for (const h of HOSTS) for (const S of [2000, 280]) for (const y of [400, 4000]) for (const q of [7.1, 20]) {
      const full = limitsAt(h, S, cuts(y, { snr: q }), meta).rSnr!;
      expect(rMinApprox(h.R, h.Teff, h.nsr, S, y, q) / full).toBeCloseTo(1, 2);
    }
    // closed form (12d), b = 0
    const closed = (h: (typeof HOSTS)[number], S: number, y: number, q: number) => h.R * meta.rsun_in_rearth
      * Math.sqrt(q * h.nsr * 1e-6 * (1 - meta.ld_u / 3))
      * ((Math.PI / (meta.duty_cycle * y * 8766)) * 215.032 * (h.Teff / 5778) ** 2 * Math.sqrt(238 / S)) ** 0.25;
    for (const h of HOSTS) expect(closed(h, 100, 8, 10) / rMinApprox(h.R, h.Teff, h.nsr, 100, 8, 10)).toBeCloseTo(1, 2);
    expect(closed(HOSTS[1], 280, 4, 7.1)).toBeCloseTo(1.1, 2);
    const sun = HOSTS[1];
    // prefactors of (12b) and (13a): an Earth in front of the Sun, 129 ppm √h, 280 W m⁻², 4 yr, T/P transits
    const e = limitsAt(sun, 280, cuts(4), meta), depth = 1e6 / meta.rsun_in_rearth ** 2;
    expect(depth).toBeCloseTo(83.9, 1);
    expect((depth * 1.25 / 129) * Math.sqrt(0.93 * e.n * e.T14)).toBeCloseTo(5.89, 1);
    expect(sMinTransits(1, 5778, 1, 4, 3)).toBeCloseTo(162.2, 1);
    expect(limitsAt(sun, 162.18, cuts(4), meta).n).toBeCloseTo(3, 3);
    const f = limitFactors(pop, P5, 4, 3);
    expect([f.rStar, f.teff, f.nsr, f.flux, f.product, f.full].map((v) => +v.toFixed(2))).toEqual([0.66, 0.95, 0.98, 1.24, 0.75, 0.74]);
  });
  it('follows the scaling R_min ∝ S^(-1/8) T^(-1/4) while transits are many', () => {
    const c = cuts(4000), a = limitsAt(HOSTS[0], 2000, c, meta).rSnr!, b = limitsAt(HOSTS[0], 200, c, meta).rSnr!;
    expect(b / a).toBeCloseTo(10 ** (1 / 8), 2);
    expect(limitsAt(HOSTS[0], 2000, cuts(64000), meta).rSnr! / a).toBeCloseTo(0.5, 2);
  });
});

describe('one-star example', () => {
  const rsun = meta.rsun_in_rearth;
  it('reproduces the limits and the last flux of the analysis notebook', () => {
    expect(exampleLimit('snr', 280, rsun)).toBeCloseTo(1.15, 1);
    expect(exampleLimit('depth', 280, rsun)).toBeCloseTo(0.93, 2);
    expect(exampleLastFlux()).toBeCloseTo(133, -1);
  });
  it('keeps 100 planets per draw and finds none without a third transit', () => {
    for (let k = 0; k < EXAMPLE.draws.length; k++) {
      const p = examplePlanets(k, 'depth', rsun);
      expect(p).toHaveLength(100);
      expect(p.filter((q) => q.detected && q.S < exampleLastFlux() * 0.99)).toHaveLength(0);
    }
  });
  it('normalises the radii: no difference without a HZIED, a weaker one with 10 % inflation', () => {
    expect(normalisedRadius(R_ROCKY[1], 1.2)).toBeCloseTo(R_ROCKY[1], 6);
    expect(normalisedRadius(1.2, 1.2)).toBeCloseTo(R_ROCKY[0], 6);
    const side = (x: number, key: 'R' | 'norm') => {
      const v = correctedPlanets('snr', rsun, x);
      return [meanSe(v.filter((p) => p.S > 280).map((p) => p[key])), meanSe(v.filter((p) => p.S <= 280).map((p) => p[key]))] as const;
    };
    const [h, c] = side(0, 'norm'), [hr, cr] = side(0, 'R'), [h1, c1] = side(0.1, 'norm');
    expect(hr.mean - cr.mean).toBeLessThan(-0.08);
    expect(Math.abs(h.mean - c.mean) / Math.hypot(h.se, c.se)).toBeLessThan(3);
    expect(Math.abs(h.mean - MEAN_ROCKY)).toBeLessThan(0.02);
    expect(h1.mean / c1.mean - 1).toBeGreaterThan(0.05);
    expect(h1.mean / c1.mean - 1).toBeLessThan(0.1);
  });
  it('shows the bias of the S/N cut when all draws are merged', () => {
    const all = EXAMPLE.draws.flatMap((_, k) => examplePlanets(k, 'snr', rsun));
    const d = (survey: boolean) => { const q = exampleMeans(all, true, survey); return q.hot.mean - q.cold.mean; };
    expect(Math.abs(d(false))).toBeLessThan(0.04);
    expect(Math.abs(d(true) - EXAMPLE.large.window_snr.dR)).toBeLessThan(0.05);
  });
});

describe('1000 surveys before and after the normalisation', () => {
  it('has a bias before and none after the normalisation', () => {
    const d = (sample: 'P4' | 'P5' | 'all', r: 'R' | 'norm') => surveyTotals(sample, false, r, SURVEYS.n_surveys);
    expect(d('P4', 'R').delta).toBeLessThan(-0.02);
    expect(d('all', 'R').delta / d('all', 'R').se).toBeLessThan(-3);
    for (const k of ['P4', 'P5', 'all'] as const) {
      expect(Math.abs(d(k, 'norm').delta) / d(k, 'norm').se).toBeLessThan(3);
      expect(Math.abs(d(k, 'norm').cold.mean - MEAN_ROCKY)).toBeLessThan(0.01);
    }
  });
  it('keeps the HZIED visible', () => {
    const q = surveyTotals('all', true, 'norm', SURVEYS.n_surveys);
    expect(q.delta).toBeGreaterThan(0.06);
    expect(q.scatter).toBeGreaterThan(0.04);
  });
});
