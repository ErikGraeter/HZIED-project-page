// Selection bias page: export decoding and detection criteria, checked against
// an independent numpy evaluation of the same population (5-realisation means).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import metaJson from '../src/data/selection_bias_meta.json';
import { HOSTS, beforeAfter, decodePopulation, evaluate, limitRatio, limitsAt, meanDelta, summarise, type Cuts, type SelectionMeta } from '../src/model/selection';

const meta = metaJson as unknown as SelectionMeta;
const raw = gunzipSync(readFileSync(new URL('../src/data/selection_bias.bin.gz', import.meta.url)));
const pop = decodePopulation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, meta);
const ALL = { P1: true, P4: true, P5: true }, P5 = { P1: false, P4: false, P5: true }, P4 = { P1: false, P4: true, P5: false };
const cuts = (years: number, o: Partial<Cuts> = {}): Cuts => ({ useSnr: false, snr: 7.1, useDepth: false, ppm: 50, years, nMin: 3, ...o });

describe('selection bias', () => {
  it('reproduces the numpy counts and mean radii', () => {
    const c = cuts(4, { useSnr: true });
    let hot = 0, cold = 0;
    for (let k = 0; k < 5; k++) {
      const s = summarise(pop, evaluate(pop, ALL, k, c, { mass: false, flux: false }), c);
      hot += s.hot.detected / 5; cold += s.cold.detected / 5;
    }
    expect(hot).toBeCloseTo(575.8, 6);
    expect(cold).toBeCloseTo(96.0, 6);
  });
  it('reproduces the radius differences of both criteria', () => {
    expect(meanDelta(pop, ALL, cuts(4))).toBeCloseTo(0.029, 3);
    expect(meanDelta(pop, ALL, cuts(4, { useSnr: true }))).toBeCloseTo(0.064, 3);
    expect(meanDelta(pop, ALL, cuts(4, { useDepth: true }))).toBeCloseTo(0.169, 3);
    expect(meanDelta(pop, P4, cuts(4, { useSnr: true }))).toBeCloseTo(-0.181, 3);
    expect(meanDelta(pop, P5, cuts(16.5, { useSnr: true }))).toBeCloseTo(-0.114, 3);
  });
  it('gives each planet the radius limit that its own cut implies', () => {
    const c = cuts(4, { useSnr: true, useDepth: true });
    for (const q of evaluate(pop, ALL, 0, c, { mass: false, flux: false }).slice(0, 3000)) {
      if (q.n < 3) { expect(q.detected).toBe(false); continue; }
      const rs = pop.R[q.i] * Math.sqrt(c.snr / q.snr), rd = pop.R[q.i] * Math.sqrt(c.ppm / pop.ppm[q.i]);
      expect(q.detected).toBe(pop.R[q.i] >= Math.max(rs, rd));
    }
  });
  it('splits the cold-to-hot ratio of the limits into host and orbit', () => {
    const p5 = limitRatio(pop, 'P5', 4, 3), p4 = limitRatio(pop, 'P4', 4, 3);
    expect([p5.host, p5.orbit, p5.limit, p5.depth].map((v) => +v.toFixed(3))).toEqual([0.607, 1.239, 0.753, 0.655]);
    expect([p4.host, p4.orbit, p4.limit, p4.depth].map((v) => +v.toFixed(3))).toEqual([1.012, 1.33, 1.363, 1.002]);
  });
  it('turns identical radius distributions into different means (control case)', () => {
    const d = (s: typeof P4, c: Cuts) => { const r = beforeAfter(pop, s, c).control; return [r.before.hot - r.before.cold, r.after.hot - r.after.cold]; };
    const s = { useSnr: true };
    for (const [set, c, want] of [[P4, cuts(4, s), -0.153], [P5, cuts(4, s), 0.135], [P5, cuts(16.5, s), -0.081], [P4, cuts(4, { useDepth: true }), 0], [P5, cuts(4, { useDepth: true }), 0.182]] as const) {
      const [b, a] = d(set, c);
      expect(b).toBe(0);
      expect(a).toBeCloseTo(want, 2);
    }
    const all = beforeAfter(pop, ALL, cuts(4, s));
    expect(all.simulated.before.hot).toBeCloseTo(2.034, 3);
    expect(all.simulated.before.cold).toBeCloseTo(2.099, 3);
  });
  it('follows the scaling R_min ∝ S^(-1/8) T^(-1/4) while transits are many', () => {
    const c = cuts(4000), a = limitsAt(HOSTS[0], 2000, c, meta).rSnr!, b = limitsAt(HOSTS[0], 200, c, meta).rSnr!;
    expect(b / a).toBeCloseTo(10 ** (1 / 8), 2);
    expect(limitsAt(HOSTS[0], 2000, cuts(64000), meta).rSnr! / a).toBeCloseTo(0.5, 2);
  });
});
