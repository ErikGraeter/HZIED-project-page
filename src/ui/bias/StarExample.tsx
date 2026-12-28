// One star, 100 planets: draw them, restrict them to the flux window of the
// test, and grey out the planets that the survey does not find.

import { useMemo, useState } from 'react';
import {
  EXAMPLE, EXAMPLE_FLUX, EXAMPLE_PPM, EXAMPLE_SNR, EXAMPLE_WINDOW, S_SPLIT, exampleLastFlux, exampleLimit, exampleMeans, examplePlanets, type ExampleCut,
} from '../../model/starExample';
import { signed } from '../format';

const W = 760, H = 400, m = { l: 46, r: 14, t: 16, b: 40 };
const [S0, S1] = EXAMPLE_FLUX;
const Y0 = 0.65, Y1 = 1.85;
const X = (S: number) => m.l + (Math.log(S0 / S) / Math.log(S0 / S1)) * (W - m.l - m.r);
const Y = (R: number) => H - m.b - ((R - Y0) / (Y1 - Y0)) * (H - m.t - m.b);
const GRID = Array.from({ length: 81 }, (_, j) => S0 * (S1 / S0) ** (j / 80));
const LAST = exampleLastFlux();

export function StarExample({ rsun }: { rsun: number }) {
  const [draw, setDraw] = useState(0);
  const [cut, setCut] = useState<ExampleCut>('snr');
  const [win, setWin] = useState(false);
  const [survey, setSurvey] = useState(false);
  const [means, setMeans] = useState(false);
  const planets = useMemo(() => examplePlanets(draw, cut, rsun), [draw, cut, rsun]);
  const shown = planets.filter((p) => !win || p.inWindow);
  const found = shown.filter((p) => p.detected).length;
  const { hot, cold } = useMemo(() => exampleMeans(planets, win, survey), [planets, win, survey]);
  const many = EXAMPLE.large[`${win ? 'window' : 'all'}_${survey ? cut : 'none'}`];
  const s = EXAMPLE.star;
  const [w0, w1] = win ? EXAMPLE_WINDOW : EXAMPLE_FLUX;
  const props: [string, string][] = [
    ['Radius', `${s.R.toFixed(2)} R⊙`], ['Mass', `${s.M.toFixed(2)} M⊙`], ['Temperature', `${s.Teff.toLocaleString('en-US')} K`], ['Luminosity', `${s.L.toFixed(2)} L⊙`],
    ['Noise in one hour', `${s.nsr.toFixed(0)} ppm`],
    ...(s.V ? [['Brightness', `V = ${s.V.toFixed(1)}`] as [string, string]] : []), ...(s.distance_pc ? [['Distance', `${s.distance_pc} pc`] as [string, string]] : []),
  ];
  return (
    <figure className="ba star-ex">
      <dl className="star-props">{props.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="ba-ctl">
        <div className="bias-chips" role="group" aria-label="Steps of the example">
          <button aria-pressed={win} onClick={() => setWin(!win)}>Window 2000 to 20 W/m²</button>
          <button aria-pressed={survey} onClick={() => setSurvey(!survey)}>Survey: grey out missed planets</button>
          <button aria-pressed={means} onClick={() => setMeans(!means)}>Mean radii</button>
        </div>
        <div className="bias-chips" role="group" aria-label="Detection cut">
          <button aria-pressed={cut === 'snr'} onClick={() => setCut('snr')}>S/N ≥ {EXAMPLE_SNR}</button>
          <button aria-pressed={cut === 'depth'} onClick={() => setCut('depth')}>δ ≥ {EXAMPLE_PPM} ppm</button>
        </div>
        <div className="bias-chips"><button onClick={() => setDraw((draw + 1) % EXAMPLE.draws.length)}>New draw</button></div>
      </div>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Radius versus absorbed flux of ${shown.length} planets around one star${survey ? `, ${found} detected` : ''}`}>
          <rect x={X(LAST)} width={X(S1) - X(LAST)} y={m.t} height={H - m.t - m.b} fill="rgba(0,0,0,0.045)" />
          <text className="lbl" x={(X(LAST) + X(EXAMPLE_WINDOW[1])) / 2} y={H - m.b - 9} textAnchor="middle">no third transit in {EXAMPLE.years} years</text>
          <g className="grid">{[0.8, 1, 1.2, 1.4, 1.6, 1.8].map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} />)}</g>
          <g className="axis">
            {[0.8, 1, 1.2, 1.4, 1.6, 1.8].map((v) => <text key={v} x={m.l - 6} y={Y(v) + 3.5} textAnchor="end">{v.toFixed(1)}</text>)}
            {[1e4, 1000, S_SPLIT, 100, 10].map((v) => <text key={v} x={X(v)} y={H - m.b + 16} textAnchor={v === S1 ? 'end' : v === S0 ? 'start' : 'middle'}>{v >= 1e4 ? v.toLocaleString('en-US') : v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle">{'← hotter\u00a0\u00a0\u00a0 absorbed flux S [W/m²]\u00a0\u00a0\u00a0 colder →'}</text>
          <text className="lbl" transform={`translate(11 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">planet radius R [R⊕]</text>
          <line x1={X(S_SPLIT)} x2={X(S_SPLIT)} y1={m.t} y2={H - m.b} stroke="var(--warm-white)" strokeDasharray="5 4" opacity={0.8} />
          {win && EXAMPLE_WINDOW.map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={m.t} y2={H - m.b} stroke="#777" /><text className="lbl" x={X(v) + (v > S_SPLIT ? -5 : 5)} y={m.t + 12} textAnchor={v > S_SPLIT ? 'end' : 'start'}>{v}</text></g>)}
          {[...shown].sort((a, b) => Number(a.detected) - Number(b.detected)).map((p, k) => {
            const off = survey && !p.detected;
            return <circle key={k} cx={X(p.S)} cy={Y(p.R)} r={4} fill={off ? '#cfcfcf' : p.S > S_SPLIT ? 'var(--hot)' : 'var(--cold)'}><title>{`${p.R.toFixed(2)} R⊕, ${p.S.toFixed(0)} W/m², period ${p.P.toFixed(0)} d${survey ? (p.detected ? ', detected' : p.threeTransits ? ', too small' : ', fewer than three transits') : ''}`}</title></circle>;
          })}
          <path d={GRID.map((S, j) => `${j ? 'L' : 'M'}${X(S).toFixed(1)} ${Y(exampleLimit(cut, S, rsun)).toFixed(1)}`).join('')} fill="none" stroke="#111" strokeWidth={2.2} />
          {means && ([[hot, w0, S_SPLIT, 'var(--hot-soft)'], [cold, S_SPLIT, w1, 'var(--cold-soft)']] as const).map(([q, a, b, c]) => q.n > 0 && (
            <g key={c}>
              {Number.isFinite(q.se) && <rect x={X(a)} width={X(b) - X(a)} y={Y(q.mean + q.se)} height={Y(q.mean - q.se) - Y(q.mean + q.se)} fill={c} opacity={0.25} />}
              <line x1={X(a)} x2={X(b)} y1={Y(q.mean)} y2={Y(q.mean)} stroke={c} strokeWidth={3} />
            </g>
          ))}
        </svg>
      </div>
      <p className="flux-read" aria-live="polite">
        <span>{shown.length} planets{survey && `, ${found} detected`}</span>
        {means && hot.n > 0 && <span className="h">{hot.n} hot, ⟨R⟩ = {hot.mean.toFixed(2)}</span>}
        {means && cold.n > 0 && <span className="c">{cold.n} cold, ⟨R⟩ = {cold.mean.toFixed(2)}</span>}
        {means && hot.n > 1 && cold.n > 1 && <span>hot minus cold = {signed(hot.mean - cold.mean, 2)} ± {Math.hypot(hot.se, cold.se).toFixed(2)} R⊕ ({EXAMPLE.n_large.toLocaleString('en-US')} planets: {Math.abs(many.dR) < 0.005 ? '0.00' : signed(many.dR, 2)})</span>}
      </p>
      <figcaption>
        <span><i className="lg-line" style={{ borderColor: '#111' }} /> smallest detectable radius from {cut === 'snr' ? '(5)' : '(4)'}, {EXAMPLE.years} years</span>
        <span><i className="dot" style={{ background: 'var(--hot)' }} /> hot</span>
        <span><i className="dot" style={{ background: 'var(--cold)' }} /> cold</span>
        {survey && <span><i className="dot" style={{ background: '#cfcfcf' }} /> not detected</span>}
        <span>all planets cross the middle of the star, no HZIED</span>
      </figcaption>
    </figure>
  );
}
