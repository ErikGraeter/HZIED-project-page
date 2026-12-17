// Radius versus absorbed flux for the planets of the test, before and after the
// survey: mean radii of both sides and means in flux bins.

import { useMemo } from 'react';
import { R_ROCKY, expectedDelta, meanSe, testPlanets, type Cuts, type Population } from '../../model/selection';
import { signed } from '../format';

const W = 460, H = 300, m = { l: 42, r: 8, t: 12, b: 38 };
const EDGES = [2000, 1000, 500, 280, 140, 60, 10];
const Y0 = 0.84, Y1 = 1.7;
const X = (S: number) => m.l + (Math.log(2000 / S) / Math.log(200)) * (W - m.l - m.r);
const Y = (R: number) => H - m.b - ((R - Y0) / (Y1 - Y0)) * (H - m.t - m.b);

type Point = { S: number; R: number };

function Panel({ title, points, st, calc }: { title: string; points: Point[]; st: number; calc: number }) {
  const d = useMemo(() => {
    const pick = (hi: number, lo: number) => points.filter((q) => q.S <= hi && q.S > lo - (lo === 10 ? 1e-6 : 0));
    const dots = (v: Point[]) => v.map((q) => `M${X(q.S).toFixed(1)} ${Y(q.R).toFixed(1)}h0`).join('');
    const hot = pick(2000, st), cold = pick(st, 10);
    return {
      dotsHot: dots(hot), dotsCold: dots(cold), hot: meanSe(hot.map((q) => q.R)), cold: meanSe(cold.map((q) => q.R)),
      bins: EDGES.slice(1).map((lo, k) => ({ x: X(Math.sqrt(lo * EDGES[k])), hot: lo >= st, ...meanSe(pick(EDGES[k], lo).map((q) => q.R)) })).filter((b) => b.n >= 5),
    };
  }, [points, st]);
  const delta = d.hot.mean - d.cold.mean, err = Math.hypot(d.hot.se, d.cold.se);
  return (
    <div className="ba-panel">
      <h4>{title}</h4>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: mean radius ${d.hot.mean.toFixed(3)} on the hot side and ${d.cold.mean.toFixed(3)} Earth radii on the cold side`}>
          <g className="grid">{[1, 1.2, 1.4, 1.6].map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} />)}</g>
          <g className="axis">
            {[1, 1.2, 1.4, 1.6].map((v) => <text key={v} x={m.l - 6} y={Y(v) + 3.5} textAnchor="end">{v.toFixed(1)}</text>)}
            {[1000, 300, 100, 30, 10].map((v) => <text key={v} x={X(v)} y={H - m.b + 15} textAnchor={v === 10 ? 'end' : 'middle'}>{v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle">{'← hotter\u00a0\u00a0\u00a0 absorbed flux S_abs [W m⁻²]\u00a0\u00a0\u00a0 colder →'}</text>
          <text className="lbl" transform={`translate(10 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">planet radius R [R⊕]</text>
          <g fill="none" strokeLinecap="round" strokeWidth={2.4}>
            <path d={d.dotsHot} stroke="var(--hot)" opacity={0.6} />
            <path d={d.dotsCold} stroke="var(--cold)" opacity={0.75} />
          </g>
          <line x1={X(st)} x2={X(st)} y1={Y(Y1)} y2={Y(Y0)} stroke="var(--warm-white)" strokeDasharray="5 4" opacity={0.8} />
          {([[d.hot, 2000, st, 'var(--hot-soft)'], [d.cold, st, 10, 'var(--cold-soft)']] as const).map(([q, a, b, c]) => Number.isFinite(q.se) && (
            <g key={c}>
              <rect x={X(a)} width={X(b) - X(a)} y={Y(q.mean + q.se)} height={Y(q.mean - q.se) - Y(q.mean + q.se)} fill={c} opacity={0.35} />
              <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke={c} strokeWidth={2.5} />
            </g>
          ))}
          {d.bins.map((b) => (
            <g key={b.x} stroke="var(--ink)" strokeWidth={1.4}>
              <line x1={b.x} x2={b.x} y1={Y(b.mean - b.se)} y2={Y(b.mean + b.se)} />
              <circle cx={b.x} cy={Y(b.mean)} r={3.4} fill="var(--bg)" />
            </g>
          ))}
        </svg>
      </div>
      <p className="flux-read">
        <span className="h">{d.hot.n} hot, ⟨R⟩ = {d.hot.mean.toFixed(3)}</span> <span className="c">{d.cold.n} cold, ⟨R⟩ = {d.cold.mean.toFixed(3)}</span>
        {Number.isFinite(err) && <span>ΔR = {signed(delta, 3)} ± {err.toFixed(3)} R⊕ (calculated: {Math.abs(calc) < 5e-4 ? '0' : signed(calc, 3)})</span>}
      </p>
    </div>
  );
}

export function FluxStep({ pop, tracers, cuts }: { pop: Population; tracers: Population; cuts: Cuts }) {
  const all = useMemo(() => testPlanets(pop, cuts), [pop, cuts]);
  const det = useMemo(() => all.filter((q) => q.detected), [all]);
  const calc = useMemo(() => expectedDelta(tracers, { P1: true, P4: true, P5: true }, cuts), [tracers, cuts]);
  const cutText = [`${cuts.years} yr`, `at least ${cuts.nMin} transit${cuts.nMin !== 1 ? 's' : ''}`, cuts.useSnr && `S/N ≥ ${cuts.snr}`, cuts.useDepth && `δ ≥ ${cuts.ppm} ppm`].filter(Boolean).join(', ');
  return (
    <figure className="ba">
      <div className="ba-grid two">
        <Panel title="Population: all transiting planets" points={all} st={pop.meta.s_thresh} calc={0} />
        <Panel title="Detected by survey" points={det} st={pop.meta.s_thresh} calc={calc} />
      </div>
      <figcaption>
        <span>{R_ROCKY[0]} to {R_ROCKY[1].toFixed(2)} R⊕ (0.5 to 5 M⊕), P1 + P4 + P5, {pop.meta.realisations} realisations together</span>
        <span><i className="lg-line" style={{ borderColor: 'var(--hot-soft)' }} /><i className="lg-line" style={{ borderColor: 'var(--cold-soft)' }} /> mean of each side with standard error</span>
        <span>open circles: means in flux bins</span>
        <span>survey: {cutText} (set above)</span>
      </figcaption>
    </figure>
  );
}
