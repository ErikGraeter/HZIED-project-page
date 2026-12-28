// The example star after the survey: detected radii, and the same planets with
// the normalised radius of equations (E1) and (E2).

import { useMemo, useState } from 'react';
import { EXAMPLE, EXAMPLE_PPM, EXAMPLE_SNR, S_SPLIT, correctedPlanets, exampleLimit, type ExampleCut } from '../../model/starExample';
import { MEAN_ROCKY, meanSe } from '../../model/selection';
import { signed } from '../format';

const W = 460, H = 310, m = { l: 42, r: 8, t: 12, b: 38 };
const S0 = 2000, S1 = 125, Y0 = 0.8, Y1 = 1.95;
const X = (S: number) => m.l + (Math.log(S0 / S) / Math.log(S0 / S1)) * (W - m.l - m.r);
const Y = (R: number) => H - m.b - ((Math.min(R, Y1) - Y0) / (Y1 - Y0)) * (H - m.t - m.b);
const GRID = Array.from({ length: 41 }, (_, j) => S0 * (S1 / S0) ** (j / 40));
const INFLATION = 0.1;

function Panel({ title, label, points, limit, dry }: { title: string; label: string; points: { S: number; R: number }[]; limit?: (S: number) => number; dry: number }) {
  const d = useMemo(() => {
    const hot = points.filter((p) => p.S > S_SPLIT), cold = points.filter((p) => p.S <= S_SPLIT);
    const dots = (v: { S: number; R: number }[]) => v.filter((q) => q.R <= Y1).map((q) => `M${X(q.S).toFixed(1)} ${Y(q.R).toFixed(1)}h0`).join('');
    return { dotsHot: dots(hot), dotsCold: dots(cold), hot: meanSe(hot.map((q) => q.R)), cold: meanSe(cold.map((q) => q.R)) };
  }, [points]);
  const delta = d.hot.mean - d.cold.mean;
  return (
    <div className="ba-panel">
      <h4>{title}</h4>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: mean ${d.hot.mean.toFixed(2)} on the hot side and ${d.cold.mean.toFixed(2)} Earth radii on the cold side`}>
          <g className="grid">{[1, 1.2, 1.4, 1.6, 1.8].map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} />)}</g>
          <g className="axis">
            {[1, 1.2, 1.4, 1.6, 1.8].map((v) => <text key={v} x={m.l - 6} y={Y(v) + 3.5} textAnchor="end">{v.toFixed(1)}</text>)}
            {[2000, 1000, 500, S_SPLIT, 150].map((v) => <text key={v} x={X(v)} y={H - m.b + 15} textAnchor={v === S0 ? 'start' : 'middle'}>{v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle">{'← hotter\u00a0\u00a0\u00a0 absorbed flux S [W/m²]\u00a0\u00a0\u00a0 colder →'}</text>
          <text className="lbl" transform={`translate(10 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">{label}</text>
          <g fill="none" strokeLinecap="round" strokeWidth={2.4}>
            <path d={d.dotsHot} stroke="var(--hot)" opacity={0.35} />
            <path d={d.dotsCold} stroke="var(--cold)" opacity={0.55} />
          </g>
          <line x1={X(S_SPLIT)} x2={X(S_SPLIT)} y1={m.t} y2={H - m.b} stroke="var(--warm-white)" strokeDasharray="5 4" opacity={0.8} />
          <line x1={X(S0)} x2={X(S1)} y1={Y(dry)} y2={Y(dry)} stroke="#111" strokeDasharray="2 3" strokeWidth={1.4} />
          {limit && <path d={GRID.map((S, j) => `${j ? 'L' : 'M'}${X(S).toFixed(1)} ${Y(limit(S)).toFixed(1)}`).join('')} fill="none" stroke="#111" strokeWidth={2} />}
          {([[d.hot, S0, S_SPLIT, 'var(--hot-soft)'], [d.cold, S_SPLIT, S1, 'var(--cold-soft)']] as const).map(([q, a, b, c]) => (
            <g key={c}>
              <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke="#fff" strokeWidth={6} />
              <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke={c} strokeWidth={3.4} />
            </g>
          ))}
        </svg>
      </div>
      <p className="flux-read">
        <span className="h">hot {d.hot.mean.toFixed(2)}</span> <span className="c">cold {d.cold.mean.toFixed(2)}</span>
        <span>hot minus cold = {Math.abs(delta) < 0.005 ? '0.00' : signed(delta, 2)} ± {Math.hypot(d.hot.se, d.cold.se).toFixed(2)} R⊕</span>
      </p>
    </div>
  );
}

export function NormalisedRadius({ rsun }: { rsun: number }) {
  const [cut, setCut] = useState<ExampleCut>('snr');
  const [inflated, setInflated] = useState(false);
  const planets = useMemo(() => correctedPlanets(cut, rsun, inflated ? INFLATION : 0), [cut, rsun, inflated]);
  const raw = useMemo(() => planets.map((p) => ({ S: p.S, R: p.R })), [planets]);
  const norm = useMemo(() => planets.map((p) => ({ S: p.S, R: p.norm })), [planets]);
  return (
    <figure className="ba star-ex norm-ex">
      <div className="ba-ctl">
        <div className="bias-chips" role="group" aria-label="Detection cut">
          <button aria-pressed={cut === 'snr'} onClick={() => setCut('snr')}>S/N ≥ {EXAMPLE_SNR}</button>
          <button aria-pressed={cut === 'depth'} onClick={() => setCut('depth')}>δ ≥ {EXAMPLE_PPM} ppm</button>
        </div>
        <div className="bias-chips"><button aria-pressed={inflated} onClick={() => setInflated(!inflated)}>HZIED: hot planets 10 % larger</button></div>
      </div>
      <div className="ba-grid two">
        <Panel title="Detected radii" label="planet radius R [R⊕]" points={raw} limit={(S) => exampleLimit(cut, S, rsun)} dry={MEAN_ROCKY} />
        <Panel title="Normalised radii" label="normalised radius [R⊕]" points={norm} dry={MEAN_ROCKY} />
      </div>
      <figcaption>
        <span>same star, {planets.length.toLocaleString('en-US')} detected of {EXAMPLE.many.S.length.toLocaleString('en-US')} planets drawn between 2000 and 20 W/m²</span>
        <span><i className="lg-line" style={{ borderColor: '#111' }} /> smallest detectable radius</span>
        <span><i className="lg-dash" style={{ borderColor: '#111' }} /> mean before the survey, without a HZIED</span>
        <span><i className="lg-line" style={{ borderColor: 'var(--hot-soft)' }} /><i className="lg-line" style={{ borderColor: 'var(--cold-soft)' }} /> mean of each side</span>
      </figcaption>
    </figure>
  );
}
