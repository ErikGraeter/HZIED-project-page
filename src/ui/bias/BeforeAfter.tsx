// Radius distributions before and after the survey, with the completeness that
// connects them.  Cuts and observing time come from the controls of the main plot.

import { useMemo, useState } from 'react';
import { MEAN_ROCKY, R_BINS, R_GRID, completeness, fRocky, simulated, surveyed, type BiasSample, type Cuts, type Population, type SidePair } from '../../model/selection';
import { signed } from '../format';

const W = 320, H = 230, m = { l: 46, r: 8, t: 12, b: 36 };
const R0 = R_GRID[0], R1 = R_GRID[R_GRID.length - 1];
const X = (r: number) => m.l + ((r - R0) / (R1 - R0)) * (W - m.l - m.r);

function Panel({ title, yMax, yTicks, yLabel, children }: { title: string; yMax: number; yTicks: number[]; yLabel: string; children: (y: (v: number) => number) => React.ReactNode }) {
  const y = (v: number) => H - m.b - (v / yMax) * (H - m.t - m.b);
  return (
    <div className="ba-panel">
      <h4>{title}</h4>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
          <g className="grid">{yTicks.map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} />)}</g>
          <g className="axis">
            {yTicks.map((v) => <text key={v} x={m.l - 5} y={y(v) + 3.5} textAnchor="end">{v}</text>)}
            {[1, 1.2, 1.4, 1.6].map((v) => <text key={v} x={X(v)} y={H - m.b + 15} textAnchor="middle">{v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 4} textAnchor="middle">planet radius R [R⊕]</text>
          <text className="lbl" transform={`translate(9 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
          {children(y)}
        </svg>
      </div>
    </div>
  );
}

const steps = (d: number[], y: (v: number) => number) =>
  d.map((v, k) => `${k ? 'L' : 'M'}${X(R_BINS[k])} ${y(v)}L${X(R_BINS[k + 1])} ${y(v)}`).join('');

const smooth = (v: number[], y: (v: number) => number) => v.map((q, k) => `${k ? 'L' : 'M'}${X(R_GRID[k])} ${y(q)}`).join('');

/** Hot solid, cold dashed, so that identical curves stay visible as two. */
function Curves({ hot, cold }: { hot: string; cold: string }) {
  return <><path d={hot} fill="none" stroke="var(--hot)" strokeWidth={2} /><path d={cold} fill="none" stroke="var(--cold-soft)" strokeWidth={2} strokeDasharray="5 4" /></>;
}
function Means({ p, y, top }: { p: SidePair; y: (v: number) => number; top: number }) {
  return (
    <>
      {([['hot', 'var(--hot)', ''], ['cold', 'var(--cold-soft)', '5 4']] as const).map(([k, c, dash]) =>
        <line key={k} x1={X(p[k])} x2={X(p[k])} y1={y(0)} y2={y(top)} stroke={c} strokeWidth={1.5} strokeDasharray={dash} opacity={0.75} />)}
    </>
  );
}

const SETS: Record<'P4' | 'P5' | 'all', { label: string; on: Record<BiasSample, boolean> }> = {
  P4: { label: 'P4', on: { P1: false, P4: true, P5: false } },
  P5: { label: 'P5', on: { P1: false, P4: false, P5: true } },
  all: { label: 'P1 + P4 + P5', on: { P1: true, P4: true, P5: true } },
};

export function BeforeAfter({ pop, cuts }: { pop: Population; cuts: Cuts }) {
  const [set, setSet] = useState<keyof typeof SETS>('P4');
  const [sim, setSim] = useState(false);
  const C = useMemo(() => completeness(pop, SETS[set].on, cuts), [pop, set, cuts]);
  const S = useMemo(() => simulated(pop, SETS[set].on, cuts), [pop, set, cuts]);
  const calc = useMemo(() => ({ hot: surveyed(C.hot), cold: surveyed(C.cold) }), [C]);
  const yMax = 3, ticks = [0, 1, 2, 3];
  const before: SidePair = sim ? { hot: S.before.hot.mean, cold: S.before.cold.mean } : { hot: MEAN_ROCKY, cold: MEAN_ROCKY };
  const after: SidePair = sim ? { hot: S.after.hot.mean, cold: S.after.cold.mean } : { hot: calc.hot.mean, cold: calc.cold.mean };
  const cutText = [cuts.useSnr && `S/N ≥ ${cuts.snr}`, cuts.useDepth && `δ ≥ ${cuts.ppm} ppm`].filter(Boolean).join(' and ') || 'no S/N or depth cut';
  const num = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '–');
  const diff = (a: number, b: number) => (Number.isFinite(a - b) ? (Math.abs(a - b) < 5e-4 ? '0' : signed(a - b, 3)) : '–');
  const pm = (v: number) => (Number.isFinite(v) ? <span className="ba-se"> ± {v.toFixed(3)}</span> : null);
  return (
    <figure className="ba">
      <div className="ba-ctl">
        <div className="bias-chips" role="group" aria-label="Sample">
          {(Object.keys(SETS) as (keyof typeof SETS)[]).map((k) => <button key={k} aria-pressed={set === k} onClick={() => setSet(k)}>{SETS[k].label}</button>)}
        </div>
        <div className="bias-chips" role="group" aria-label="Curves">
          <button aria-pressed={!sim} onClick={() => setSim(false)}>Calculated</button>
          <button aria-pressed={sim} onClick={() => setSim(true)}>Simulated planets</button>
        </div>
      </div>
      <div className="ba-grid">
        <Panel title="Population, f(R) ∝ 1/R" yMax={yMax} yTicks={ticks} yLabel="probability density">
          {(y) => <><Means p={before} y={y} top={yMax} />{sim
            ? <Curves hot={steps(S.before.hot.hist, y)} cold={steps(S.before.cold.hist, y)} />
            : <Curves hot={smooth(R_GRID.map(fRocky), y)} cold={smooth(R_GRID.map(fRocky), y)} />}</>}
        </Panel>
        <Panel title="Completeness, C(R)" yMax={1.05} yTicks={[0, 0.25, 0.5, 0.75, 1]} yLabel="fraction detectable">
          {(y) => <Curves hot={smooth(C.hot, y)} cold={smooth(C.cold, y)} />}
        </Panel>
        <Panel title="Detected by survey, f(R) C(R)" yMax={yMax} yTicks={ticks} yLabel="probability density">
          {(y) => <><Means p={after} y={y} top={yMax} />{sim
            ? <Curves hot={steps(S.after.hot.hist, y)} cold={steps(S.after.cold.hist, y)} />
            : <Curves hot={smooth(calc.hot.density, y)} cold={smooth(calc.cold.density, y)} />}</>}
        </Panel>
      </div>
      <figcaption>
        <span><i className="lg-line" style={{ borderColor: 'var(--hot)' }} /> hot, 280 to 2000 W m⁻²</span>
        <span><i className="lg-dash" style={{ borderColor: 'var(--cold-soft)' }} /> cold, 10 to 280 W m⁻²</span>
        <span>vertical lines: mean radius</span>
        <span>planets of 0.5 to 5 M⊕, radii from Bergsten et al. (2022)</span>
        <span>{cuts.years} yr, at least {cuts.nMin} transit{cuts.nMin !== 1 ? 's' : ''}, {cutText} (set above)</span>
      </figcaption>
      <div className="table-scroll">
        <table className="prov bias-table ba-table">
          <thead>
            <tr><th rowSpan={2}>Mean radius [R⊕], {SETS[set].label}</th><th colSpan={3}>Population</th><th colSpan={3}>Detected by survey</th></tr>
            <tr><th className="hot">Hot</th><th className="cold">Cold</th><th>ΔR</th><th className="hot">Hot</th><th className="cold">Cold</th><th>ΔR</th></tr>
          </thead>
          <tbody>
            <tr className={sim ? '' : 'on'}>
              <td>Calculated</td><td>{num(MEAN_ROCKY)}</td><td>{num(MEAN_ROCKY)}</td><td><b>0</b></td>
              <td>{num(calc.hot.mean)}</td><td>{num(calc.cold.mean)}</td><td><b>{diff(calc.hot.mean, calc.cold.mean)}</b></td>
            </tr>
            <tr className={sim ? 'on' : ''}>
              <td>Simulated planets, {pop.pooled ?? pop.meta.realisations} realisations</td>
              {([S.before, S.after] as const).flatMap((q, k) => [
                <td key={`h${k}`}>{num(q.hot.mean)}</td>, <td key={`c${k}`}>{num(q.cold.mean)}</td>,
                <td key={`d${k}`}><b>{diff(q.hot.mean, q.cold.mean)}</b>{pm(Math.hypot(q.hot.se, q.cold.se))}</td>,
              ])}
            </tr>
          </tbody>
        </table>
      </div>
    </figure>
  );
}
