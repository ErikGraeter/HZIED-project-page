// Many simulated surveys on top of each other: mean radii of the hot and cold
// planets as detected, and after the normalisation to each planet's own limit.

import { useMemo, useState } from 'react';
import { MEAN_ROCKY } from '../../model/selection';
import { SURVEYS, surveyTotals, type SurveyRadius, type SurveySample, type SurveyTotals } from '../../model/surveyMeans';
import { signed } from '../format';

const W = 460, H = 340, m = { l: 46, r: 8, t: 12, b: 38 };
const S0 = 2000, S1 = 10, SPLIT = 280, Y0 = 1.13, Y1 = 1.46;
const X = (S: number) => m.l + (Math.log(S0 / S) / Math.log(S0 / S1)) * (W - m.l - m.r);
const Y = (R: number) => H - m.b - ((R - Y0) / (Y1 - Y0)) * (H - m.t - m.b);
const COUNTS = [1, 10, 100, 1000];
const OPACITY: Record<number, number> = { 1: 0, 10: 0.45, 100: 0.2, 1000: 0.07 };
const TICKS = [1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45];
const SAMPLES: [SurveySample, string][] = [['P4', 'P4 (M dwarfs)'], ['P5', 'P5'], ['all', 'P1 + P4 + P5']];

function Panel({ title, t, bins, count }: { title: string; t: SurveyTotals; bins: { S: number; mean: number; se: number }[]; count: number }) {
  const sides = [[t.hot, S0, SPLIT, 'var(--hot)', 'var(--hot-soft)'], [t.cold, SPLIT, S1, 'var(--cold)', 'var(--cold-soft)']] as const;
  return (
    <div className="ba-panel">
      <h4>{title}</h4>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, ${count} surveys: mean radius ${t.hot.mean.toFixed(3)} on the hot side and ${t.cold.mean.toFixed(3)} Earth radii on the cold side`}>
          <defs><clipPath id="stack-clip"><rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} /></clipPath></defs>
          <g className="grid">{TICKS.map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} />)}</g>
          <g className="axis">
            {TICKS.map((v) => <text key={v} x={m.l - 6} y={Y(v) + 3.5} textAnchor="end">{v.toFixed(2)}</text>)}
            {[2000, 1000, SPLIT, 100, 30, 10].map((v) => <text key={v} x={X(v)} y={H - m.b + 15} textAnchor={v === S0 ? 'start' : v === S1 ? 'end' : 'middle'}>{v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle">{'← hotter\u00a0\u00a0\u00a0 absorbed flux S [W/m²]\u00a0\u00a0\u00a0 colder →'}</text>
          <text className="lbl" transform={`translate(10 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">mean radius [R⊕]</text>
          <g clipPath="url(#stack-clip)">
            {sides.map(([q, a, b, c]) => <g key={c} stroke={c} strokeWidth={0.9} opacity={1}>{count > 1 && q.each.map((v, k) => <line key={k} x1={X(a)} x2={X(b)} y1={Y(v)} y2={Y(v)} strokeOpacity={OPACITY[count]} />)}</g>)}
            <line x1={X(SPLIT)} x2={X(SPLIT)} y1={m.t} y2={H - m.b} stroke="var(--warm-white)" strokeDasharray="5 4" opacity={0.8} />
            <line x1={X(S0)} x2={X(S1)} y1={Y(MEAN_ROCKY)} y2={Y(MEAN_ROCKY)} stroke="#111" strokeDasharray="2 3" strokeWidth={1.5} />
            {sides.map(([q, a, b, , c]) => (
              <g key={c}>
                <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke="#fff" strokeWidth={6.5} />
                <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke={c} strokeWidth={3.6} />
              </g>
            ))}
            {count === SURVEYS.n_surveys && bins.map((b) => (
              <g key={b.S} stroke="#111" strokeWidth={1.4}>
                <line x1={X(b.S)} x2={X(b.S)} y1={Y(b.mean - b.se)} y2={Y(b.mean + b.se)} />
                <circle cx={X(b.S)} cy={Y(b.mean)} r={3.6} fill="#fff" />
              </g>
            ))}
          </g>
        </svg>
      </div>
      <p className="flux-read">
        <span className="h">hot {t.hot.mean.toFixed(3)}</span> <span className="c">cold {t.cold.mean.toFixed(3)}</span>
        <span>hot minus cold = {Math.abs(t.delta) < 5e-4 ? '0.000' : signed(t.delta, 3)} ± {t.se.toFixed(3)} R⊕</span>
      </p>
    </div>
  );
}

export function SurveyStack() {
  const [sample, setSample] = useState<SurveySample>('P4');
  const [count, setCount] = useState(1000);
  const [hzied, setHzied] = useState(false);
  const [raw, norm] = useMemo(() => (['R', 'norm'] as SurveyRadius[]).map((r) => surveyTotals(sample, hzied, r, count)), [sample, hzied, count]);
  const block = SURVEYS.samples[sample][hzied ? 'hzied' : 'null'];
  return (
    <figure className="ba star-ex stack-ex">
      <div className="ba-ctl">
        <div className="bias-chips" role="group" aria-label="Stellar sample">{SAMPLES.map(([k, l]) => <button key={k} aria-pressed={sample === k} onClick={() => setSample(k)}>{l}</button>)}</div>
        <div className="bias-chips" role="group" aria-label="Number of surveys">{COUNTS.map((v) => <button key={v} aria-pressed={count === v} onClick={() => setCount(v)}>{v === 1 ? '1 survey' : v}</button>)}</div>
        <div className="bias-chips"><button aria-pressed={hzied} onClick={() => setHzied(!hzied)}>HZIED: steam atmospheres</button></div>
      </div>
      <div className="ba-grid two">
        <Panel title="Detected radii" t={raw} bins={block.R.bins} count={count} />
        <Panel title="Normalised radii" t={norm} bins={block.norm.bins} count={count} />
      </div>
      <figcaption>
        <span>{(raw.hot.n + raw.cold.n).toLocaleString('en-US')} detected planets, {SURVEYS.years} years, S/N ≥ 7.1</span>
        {count > 1 && <span>thin lines: means of each single survey</span>}
        <span><i className="lg-line" style={{ borderColor: 'var(--hot-soft)' }} /><i className="lg-line" style={{ borderColor: 'var(--cold-soft)' }} /> {count > 1 ? 'mean of all surveys shown' : 'mean of each side'}</span>
        {count === SURVEYS.n_surveys && <span>circles: means in flux bins</span>}
        <span><i className="lg-dash" style={{ borderColor: '#111' }} /> mean before the survey, without a HZIED</span>
        <span>hot minus cold changes by ± {raw.scatter.toFixed(2)} R⊕ from survey to survey</span>
      </figcaption>
    </figure>
  );
}
