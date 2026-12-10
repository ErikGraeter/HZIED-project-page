// Section 05 (Mission duration): HZIED significance and detection power vs the
// observing time on LOPS2, and one field vs three fields, from the manuscript's
// Results Monte Carlo (100 realisations per scenario and time).

import { useEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear } from 'd3-scale';
import {
  findSeries, firstTimeReaching, power, LEVELS, SCENARIOS, SCENARIO_COLOR, SCENARIO_DASH, SCENARIO_DEF, SCENARIO_LABEL,
  type DurationData, type DurationSeries, type LevelKey, type Observable, type Scenario, type Schedule,
} from '../../model/duration';

type Metric = 'z90' | 'power';
const GREY = 'rgba(233,237,244,0.42)';
const FIELD_LABEL: Record<number, string> = { 2: 'LOPN1', 4: 'third field' };

function useNarrow(ref: React.RefObject<HTMLDivElement | null>, w = 560) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver((e) => setNarrow(e[0].contentRect.width < w));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref, w]);
  return narrow;
}

const fmtZ = (z: number) => (Number.isFinite(z) ? `${Math.max(0, z).toFixed(1)}σ` : '—');
const pct = (p: number) => (Number.isFinite(p) ? `${Math.round(100 * p)} %` : '—');
const yrs = (t: number | null) => (t === null ? 'not within 10 yr' : `${t} yr`);

export function DurationSection({ data }: { data: DurationData }) {
  const [observable, setObservable] = useState<Observable>('radius');
  const [schedule, setSchedule] = useState<Schedule>('one_field');
  const [metric, setMetric] = useState<Metric>('z90');
  const [levelKey, setLevelKey] = useState<LevelKey>('p05');
  const [year, setYear] = useState(2);
  const level = LEVELS.find((l) => l.key === levelKey)!;
  const cfg = data.config;

  const get = (sch: Schedule, obs: Observable, sc: Scenario) => findSeries(data, sch, obs, sc)!;
  const shown = SCENARIOS.map((sc) => get(schedule, observable, sc));
  const tMax = Math.max(...shown[0].times);
  const yr = Math.min(year, tMax);
  const iYr = shown[0].times.indexOf(yr);

  // headline numbers (one field, from the data)
  const key = useMemo(() => {
    const p05 = LEVELS[0].z;
    return {
      rGoal: firstTimeReaching(get('one_field', 'radius', 'mission_goal'), p05),
      rOpt: firstTimeReaching(get('one_field', 'radius', 'optimistic'), p05),
      dGoal3: firstTimeReaching(get('one_field', 'density', 'mission_goal'), 3),
      dOpt: firstTimeReaching(get('one_field', 'density', 'optimistic'), p05),
      dPess: firstTimeReaching(get('one_field', 'density', 'pessimistic'), p05),
      cold2: get('one_field', 'radius', 'mission_goal').n_cold[1],
      cold10: get('one_field', 'radius', 'mission_goal').n_cold[9],
      n2: get('one_field', 'radius', 'mission_goal').n_planets[1],
      n10: get('one_field', 'radius', 'mission_goal').n_planets[9],
      powR4: power(get('one_field', 'radius', 'mission_goal').z[3], p05).p,
      powR1: power(get('one_field', 'radius', 'mission_goal').z[0], p05).p,
    };
  }, [data]);

  const threeVsOne = useMemo(() => SCENARIOS.map((sc) => {
    const one = get('one_field', 'density', sc), three = get('three_fields', 'density', sc);
    return { sc, one: one.Z90[5], three: three.Z90[5], nOne: one.n_planets[5], nThree: three.n_planets[5], cOne: one.n_cold[5], cThree: three.n_cold[5] };
  }), [data]);

  return (
    <section className="section" aria-labelledby="duration">
      <div className="section-head">
        <div className="section-num">05 Mission duration</div>
        <div>
          <h2 id="duration">How long must PLATO look?</h2>
          <p className="lede">Cold-side planets orbit slowly, so every additional year on a field adds the planets the test is missing. The full simulation of the manuscript (100 surveys per scenario) is repeated here for observing times of one to ten years.</p>
        </div>
      </div>

      <div className="dur-controls err-controls" role="group" aria-label="Mission-duration figure">
        <div className="err-ctl">
          <span className="ctl-k">Observable</span>
          <div className="seg" role="group" aria-label="Observable">
            <button aria-pressed={observable === 'radius'} onClick={() => setObservable('radius')}>Radius (photometry)</button>
            <button aria-pressed={observable === 'density'} onClick={() => setObservable('density')}>Density (with RV masses)</button>
          </div>
        </div>
        <div className="err-ctl">
          <span className="ctl-k">Observing strategy</span>
          <div className="seg" role="group" aria-label="Observing strategy">
            <button aria-pressed={schedule === 'one_field'} onClick={() => setSchedule('one_field')}>LOPS2 only</button>
            <button aria-pressed={schedule === 'three_fields'} onClick={() => setSchedule('three_fields')}>3 fields × 2 yr</button>
          </div>
        </div>
        <div className="err-ctl">
          <span className="ctl-k">Show</span>
          <div className="seg" role="group" aria-label="Quantity">
            <button aria-pressed={metric === 'z90'} onClick={() => setMetric('z90')}>Z₉₀</button>
            <button aria-pressed={metric === 'power'} onClick={() => setMetric('power')}>Detection power</button>
          </div>
        </div>
        {metric === 'power' && (
          <div className="err-ctl">
            <span className="ctl-k">Detection at</span>
            <div className="seg" role="group" aria-label="Significance level">
              {LEVELS.map((l) => <button key={l.key} aria-pressed={levelKey === l.key} onClick={() => setLevelKey(l.key)}>{l.label}</button>)}
            </div>
          </div>
        )}
        <label className="err-ctl dur-year">
          <span className="ctl-k">Observing time: <strong>{yr} yr</strong></span>
          <input type="range" min={1} max={tMax} step={1} value={yr} onChange={(e) => setYear(+e.target.value)} aria-label="Observing time in years" />
        </label>
      </div>

      <figure className="figure card dur-card">
        <h4>{observable === 'radius' ? 'Radius test' : 'Density test'}, {schedule === 'one_field' ? 'continuous observation of LOPS2' : 'three fields observed for two years each'}
          <span className="err-meta"> ({cfg.samples.join('+')}, {cfg.n_realisations} surveys per point)</span></h4>
        <div className="chart-legend">
          {SCENARIOS.map((sc) => (
            <span key={sc}><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" stroke={SCENARIO_COLOR[sc]} strokeWidth="2.2" strokeDasharray={SCENARIO_DASH[sc]} /></svg>{SCENARIO_LABEL[sc]}</span>
          ))}
          {observable === 'density' && schedule === 'one_field' && <span><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" stroke={GREY} strokeWidth="1.4" /></svg>radius test, same scenario</span>}
          {schedule === 'three_fields' && <span><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" stroke="rgba(233,237,244,0.7)" strokeWidth="1" opacity="0.55" /></svg>LOPS2 only, for comparison</span>}
        </div>
        <DurationChart data={data} schedule={schedule} observable={observable} metric={metric} zLevel={level.z} levelLabel={level.label}
          year={yr} onYear={setYear} />
        <figcaption>
          {metric === 'z90'
            ? <>Z₉₀ is the significance that 90 % of the simulated surveys reach. The one-sided Welch t-test p-value of each survey is converted to Z = Φ⁻¹(1 − p), and Z₉₀ is its 10th percentile. The HZIED is reliably detected at a level Z when Z₉₀ ≥ Z. The bands show the 16–84 % bootstrap interval over the surveys.</>
            : <>Detection power: fraction of the {cfg.n_realisations} surveys whose one-sided Welch t-test reaches {level.label}. Bands: binomial standard error. The dotted line marks the 90 % criterion of the manuscript.</>}
          {' '}Each survey redraws the population and the measurement noise; surveys with fewer than three planets on one side count as non-detections.
          {schedule === 'three_fields' ? ' Further fields use the LOPS2 stars with an independent planet population, since their catalogues are not yet available.' : ''}
        </figcaption>
      </figure>

      <div className="table-scroll dur-readout">
        <table className="prov err-table">
          <thead>
            <tr><th>After {yr} yr</th><th>planets</th><th>cold side</th><th>Z₉₀</th><th>power, {level.label}</th><th>90 % power at {level.label}</th></tr>
          </thead>
          <tbody>
            {shown.map((s: DurationSeries) => {
              const pw = power(s.z[iYr], level.z);
              const first = firstTimeReaching(s, level.z);
              return (
                <tr key={s.scenario}>
                  <td><i className="lg-dot" style={{ background: SCENARIO_COLOR[s.scenario] }} /> {SCENARIO_LABEL[s.scenario]}</td>
                  <td>{Math.round(s.n_planets[iYr])}</td>
                  <td>{Math.round(s.n_cold[iYr])}</td>
                  <td>{fmtZ(s.Z90[iYr])}</td>
                  <td>{pct(pw.p)}</td>
                  <td>{first === null ? `not within ${tMax} yr` : `after ${first} yr`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="err-foot">Medians over the surveys for the {observable} test{schedule === 'three_fields' ? ', all fields combined' : ''}. The significance level is set with the "Detection power" switch.</p>

      <div className="cols dur-cols">
        <div className="prose">
          <h3>Radii alone need many years</h3>
          <p>With PLATO's mission-goal radii (3 %), the radius test reaches p &lt; 0.05 in {pct(key.powR1)} of the surveys after one year and in {pct(key.powR4)} after four; the 90 % criterion is met after <strong>{yrs(key.rGoal)}</strong>. With the per-planet optimistic radius errors this takes <strong>{yrs(key.rOpt)}</strong>. Beyond about five years the radius significance no longer rises, although the sample keeps growing.</p>
          <p>A longer mission mainly adds cold-side planets. After two years a median survey holds {Math.round(key.n2)} planets, of which {Math.round(key.cold2)} lie below S<sub>thresh</sub>; after ten years it is {Math.round(key.n10)} and {Math.round(key.cold10)}.</p>
        </div>
        <div className="prose">
          <h3>Density test with RV masses</h3>
          <p>Bulk density turns the radius step into a step roughly three times larger. With mission-goal masses (10 %) the density test passes 3σ in 90 % of the surveys after <strong>{yrs(key.dGoal3)}</strong>. With realistic RV masses it takes longer. With the optimistic follow-up (σ<sub>RV</sub> = 0.5 m/s, 1000 RVs per planet) p &lt; 0.05 in 90 % of the surveys takes <strong>{yrs(key.dOpt)}</strong>; with the pessimistic follow-up (1 m/s, 100 RVs) it takes {key.dPess === null ? 'longer than ten years' : `${key.dPess} yr`}. For the density test, the precision of the RV follow-up matters more than the length of the PLATO baseline.</p>
          <h3>One field or three?</h3>
          <p>After six years, three fields of two years each give {threeVsOne.map((r) => `${Math.round(r.nThree)}`).join(' / ')} planets against {threeVsOne.map((r) => `${Math.round(r.nOne)}`).join(' / ')} for LOPS2 alone (mission goal / optimistic / pessimistic), with {Math.round(threeVsOne[0].cThree)} instead of {Math.round(threeVsOne[0].cOne)} cold-side planets (mission goal). The further fields are approximated by the LOPS2 stars. The density Z₉₀ after six years is {threeVsOne.map((r) => fmtZ(r.three)).join(' / ')} for three fields and {threeVsOne.map((r) => fmtZ(r.one)).join(' / ')} for one field.</p>
        </div>
      </div>

      <div className="table-scroll" style={{ marginTop: 18 }}>
        <table className="prov dur-def">
          <thead><tr><th>Scenario</th><th>σ_R</th><th>σ_S</th><th>σ_M</th></tr></thead>
          <tbody>{SCENARIOS.map((sc) => <tr key={sc}><td>{SCENARIO_LABEL[sc]}</td><td>{SCENARIO_DEF[sc].R}</td><td>{SCENARIO_DEF[sc].S}</td><td>{SCENARIO_DEF[sc].M}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="err-foot">
        <span className="tag toy">preliminary</span> Results of the manuscript in preparation; p-values above about 3σ rely on the analytic tail of the t-distribution and are not yet calibrated against simulations without a signal.
        Setup: {cfg.samples.join(', ')} around PIC stars in LOPS2, S<sub>thresh</sub> = {cfg.S_thresh} W m⁻², w<sub>rr</sub> = {cfg.wrr}, f<sub>rgh</sub> = {cfg.f_rgh}, AGNI inflation{cfg.use_dl21 ? ' with DL21' : ''}, depth ≥ {cfg.depth_min_ppm} ppm, {cfg.M_min}–{cfg.M_max} M⊕{cfg.non_grazing ? ', non-grazing transits' : ''}, at least three transits.
        Source: <code>{data.provenance.source}</code>{data.provenance.hzied_commit ? <>, pipeline commit <code>{data.provenance.hzied_commit}</code>{data.provenance.hzied_uncommitted_science_files ? ' (with uncommitted changes)' : ''}</> : null}.
      </p>
    </section>
  );
}

function DurationChart({ data, schedule, observable, metric, zLevel, levelLabel, year, onYear }: {
  data: DurationData; schedule: Schedule; observable: Observable; metric: Metric; zLevel: number; levelLabel: string; year: number; onYear: (y: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(box);
  const W = narrow ? 420 : 900, H = narrow ? 340 : 400;
  const m = { l: 50, r: narrow ? 30 : 40, t: 14, b: 44 };
  const get = (sch: Schedule, obs: Observable, sc: Scenario) => findSeries(data, sch, obs, sc)!;
  const main = SCENARIOS.map((sc) => get(schedule, observable, sc));
  const tMax = Math.max(...main[0].times);
  const x = scaleLinear().domain([0.6, tMax + 0.4]).range([m.l, W - m.r]);

  const val = (s: DurationSeries, i: number): [number, number, number] => {
    if (metric === 'z90') return [Math.max(0, s.Z90[i]), Math.max(0, s.Z90_low[i]), Math.max(0, s.Z90_high[i])];
    const { p, se } = power(s.z[i], zLevel);
    return [p, Math.max(0, p - se), Math.min(1, p + se)];
  };
  const refs: DurationSeries[] = [];
  if (observable === 'density' && schedule === 'one_field') SCENARIOS.forEach((sc) => refs.push(get(schedule, 'radius', sc)));
  const compare = schedule === 'three_fields' ? SCENARIOS.map((sc) => get('one_field', observable, sc)) : [];

  const zTop = metric === 'z90'
    ? Math.max(3.5, Math.ceil(Math.max(...[...main, ...refs, ...compare].flatMap((s) => s.times.map((t, i) => (t <= tMax ? val(s, i)[2] : 0)))) + 0.3))
    : 1;
  const y = scaleLinear().domain([0, zTop]).range([H - m.b, m.t]);
  const ticks = metric === 'z90' ? y.ticks(6) : [0, 0.25, 0.5, 0.75, 0.9, 1];

  const path = (s: DurationSeries, k: 0 | 1 | 2) =>
    s.times.map((t, i) => (t <= tMax ? `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(val(s, i)[k]).toFixed(1)}` : '')).join('');
  const band = (s: DurationSeries) => {
    const idx = s.times.map((t, i) => [t, i] as const).filter(([t]) => t <= tMax);
    const up = idx.map(([t, i]) => `${x(t).toFixed(1)},${y(val(s, i)[2]).toFixed(1)}`);
    const dn = idx.slice().reverse().map(([t, i]) => `${x(t).toFixed(1)},${y(val(s, i)[1]).toFixed(1)}`);
    return `M${up.join('L')}L${dn.join('L')}Z`;
  };
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    onYear(Math.min(tMax, Math.max(1, Math.round(x.invert(px)))));
  };
  const iYr = main[0].times.indexOf(year);

  return (
    <div className="chart" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" onPointerDown={pick} style={{ cursor: 'pointer', touchAction: 'pan-y' }}
        aria-label={`${metric === 'z90' ? 'Significance reached in 90 % of surveys' : 'Detection power'} versus observing time`}>
        <g className="grid">{ticks.map((t) => <line key={t} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />)}</g>
        {metric === 'z90' && [3, 5].filter((z) => z <= zTop).map((z) => (
          <g key={z}>
            <line x1={m.l} x2={W - m.r} y1={y(z)} y2={y(z)} stroke="rgba(255,190,140,0.55)" strokeDasharray="5 4" />
            <text className="lbl" x={W - m.r + 4} y={y(z) + 4} style={{ fontSize: 10.5 }}>{z}σ</text>
          </g>
        ))}
        {metric === 'power' && (
          <g>
            <line x1={m.l} x2={W - m.r} y1={y(0.9)} y2={y(0.9)} stroke="rgba(255,190,140,0.65)" strokeDasharray="2 3" />
            <text className="lbl" x={W - m.r + 4} y={y(0.9) + 4} style={{ fontSize: 10.5 }}>90 %</text>
          </g>
        )}
        {schedule === 'three_fields' && [2, 4].map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} stroke="rgba(233,237,244,0.22)" strokeDasharray="1 3" />
            <text className="lbl" x={x(t) + 4} y={H - m.b - 8} style={{ fontSize: 10 }}>{FIELD_LABEL[t]} →</text>
          </g>
        ))}
        <line x1={x(year)} x2={x(year)} y1={m.t} y2={H - m.b} stroke="rgba(246,236,222,0.35)" strokeWidth={1} />

        {refs.map((s) => <path key={`r${s.scenario}`} d={path(s, 0)} fill="none" stroke={GREY} strokeWidth={1.3} strokeDasharray={SCENARIO_DASH[s.scenario]} />)}
        {compare.map((s) => <path key={`c${s.scenario}`} d={path(s, 0)} fill="none" stroke={SCENARIO_COLOR[s.scenario]} strokeWidth={1} opacity={0.45} />)}
        {main.map((s) => <path key={`b${s.scenario}`} d={band(s)} fill={SCENARIO_COLOR[s.scenario]} opacity={0.14} />)}
        {main.map((s) => (
          <g key={s.scenario}>
            <path d={path(s, 0)} fill="none" stroke={SCENARIO_COLOR[s.scenario]} strokeWidth={2.2} strokeDasharray={SCENARIO_DASH[s.scenario]} />
            {s.times.map((t, i) => t <= tMax && (
              <circle key={t} cx={x(t)} cy={y(val(s, i)[0])} r={i === iYr ? 4.6 : 2.8} fill={SCENARIO_COLOR[s.scenario]} stroke="#05070b" strokeWidth={i === iYr ? 1.4 : 0.6} />
            ))}
          </g>
        ))}

        <g className="axis">
          <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} />
          <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} />
          {main[0].times.filter((t) => t <= tMax).map((t) => <text key={t} x={x(t)} y={H - m.b + 16} textAnchor="middle" style={t === year ? { fill: 'var(--ink)' } : undefined}>{t}</text>)}
          {ticks.map((t) => <text key={t} x={m.l - 8} y={y(t) + 3} textAnchor="end">{metric === 'z90' ? `${t}σ` : `${Math.round(100 * t)}%`}</text>)}
        </g>
        <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle">{schedule === 'one_field' ? 'Observing time on LOPS2 (yr)' : 'Mission time (yr)'}</text>
        <text className="lbl" transform={`translate(13 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">
          {metric === 'z90' ? 'Z₉₀: significance in 90 % of surveys' : `Power: surveys with ${levelLabel}`}
        </text>
      </svg>
    </div>
  );
}
