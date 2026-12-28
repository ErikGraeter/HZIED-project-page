// Selection bias page (#selection-bias): interactive null population and the
// equations that decide which planets are detected.

import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BIAS_SAMPLES, HOSTS, evaluate, fetchPooled, fetchPopulation, fluxTrend, limitFactors, limitRatio, limitsAt, expectedDelta, summarise, withWindow,
  type BiasSample, type Cuts, type Filters, type LimitFactors, type PooledMeta, type Population, type SelectionMeta, type SideSummary,
} from '../../model/selection';
import { fmt, fmtSigma, signed } from '../format';
import { BeforeAfter } from './BeforeAfter';
import { BiasPlot, type Stage } from './BiasPlot';
import { LimitPlot } from './LimitPlot';
import { StarExample } from './StarExample';
import { NormalisedRadius } from './NormalisedRadius';
import { SurveyStack } from './SurveyStack';
import { FluxStep } from './FluxStep';
import {
  Eq, Lst, M, Mst, NSR, Nmin, Ntr, Rdepth, Rp, Rsn, Rst, SN, Sabs, T14, dmin, floor, frac, gap, i, n, o, paren, qmin, row, sqrt, sub, subsup, sup, t, unit,
} from './Equation';

const metaFile = import.meta.glob<SelectionMeta>('../../data/selection_bias_meta.json', { eager: true, import: 'default' });
const binFile = import.meta.glob<string>('../../data/selection_bias.bin.gz', { eager: true, query: '?url', import: 'default' });
const pooledMetaFile = import.meta.glob<PooledMeta>('../../data/selection_bias_pooled_meta.json', { eager: true, import: 'default' });
const pooledFile = import.meta.glob<string>('../../data/selection_bias_pooled.bin.gz', { eager: true, query: '?url', import: 'default' });
const META = Object.values(metaFile)[0];
const POOLED_META = Object.values(pooledMetaFile)[0];
const POOLED_URL = Object.values(pooledFile)[0];
const BIN_URL = Object.values(binFile)[0];

const TEST_WINDOW: [number, number] = [10, 2000];
const FLUX_PRESETS: [string, [number, number]][] = [['10 to 2000 (test)', TEST_WINDOW], ['10 to 10k', [10, 1e4]], ['0 to 1M', [0, 1e6]]];
/** Two significant digits, so that the logarithmic sliders give round limits. */
const round2 = (x: number) => Number(x.toPrecision(2));
const fmtS = (x: number) => (x >= 1e6 ? `${x / 1e6}M` : x >= 1e4 ? `${x / 1e3}k` : String(x));
const TREND_EDGES = [1e6, 1e5, 1e4, 2000, 280, 100, 10];
const START: Cuts = { useSnr: true, snr: 7.1, useDepth: false, ppm: 50, years: 4, nMin: 3 };
const int = (x: number) => x.toLocaleString('en-US');
const sgn = (x: number, d = 2) => (Number.isFinite(x) ? signed(x, d) : '–');
const share = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : '–');

function Chips({ label, values, current, on, format }: { label: string; values: number[]; current: number | null; on: (v: number) => void; format: (v: number) => string }) {
  return (
    <div className="bias-chips" role="group" aria-label={label}>
      {values.map((v) => <button key={v} aria-pressed={current === v} onClick={() => on(v)}>{format(v)}</button>)}
    </div>
  );
}

export default function BiasPage() {
  const [pop, setPop] = useState<Population | null>(null);
  const [error, setError] = useState('');
  const [cuts, setCuts] = useState<Cuts>(START);
  const [samples, setSamples] = useState<Record<BiasSample, boolean>>({ P1: true, P4: true, P5: true });
  const [filters, setFilters] = useState<Filters>({ mass: true, flux: false });
  const [stage, setStage] = useState<Stage>('both');
  const [real, setReal] = useState(0);
  const [fluxWin, setFluxWin] = useState<[number, number]>(TEST_WINDOW);
  const [binned, setBinned] = useState(false);
  const [usePooled, setUsePooled] = useState(false);
  const [pooled, setPooled] = useState<Population | null>(null);
  const [pooledError, setPooledError] = useState('');
  const set = (c: Partial<Cuts>) => setCuts((p) => ({ ...p, ...c }));

  useEffect(() => {
    if (!META || !BIN_URL) { setError('The population has not been exported (scripts/export_selection_bias.py).'); return; }
    let alive = true;
    fetchPopulation(BIN_URL, META).then((p) => alive && setPop(p)).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, []);

  // the 100 pooled realisations (5 MB) follow once the page is up; they also carry the calculated values
  useEffect(() => {
    if (!pop || pooled || !META || !POOLED_META || !POOLED_URL) return;
    let alive = true;
    fetchPooled(POOLED_URL, POOLED_META, META).then((p) => alive && setPooled(p)).catch((e: Error) => { if (alive) { setPooledError(e.message); setUsePooled(false); } });
    return () => { alive = false; };
  }, [pop, pooled]);

  // heavy parts follow the controls with low priority, so that the sliders stay responsive
  const later = useDeferredValue(cuts);
  const many = usePooled && !!pooled, tracers = pooled ?? pop;
  const laterWin = useDeferredValue(fluxWin);
  const base = many ? pooled : pop;
  const src = useMemo(() => (base ? withWindow(base, laterWin[0], laterWin[1]) : null), [base, laterWin]);
  const winText = `${fmtS(laterWin[0])} to ${fmtS(laterWin[1])} W/m²`;
  // the pooled file holds only the planets of the test's mass range
  const shown = useMemo(() => (many ? { ...filters, mass: true } : filters), [many, filters]);
  const planets = useMemo(() => (src ? evaluate(src, samples, many ? 0 : real, later, shown) : []), [src, samples, many, real, later, shown]);
  const sum = useMemo(() => (src ? summarise(src, planets, later) : null), [src, planets, later]);
  const calc = useMemo(() => (tracers && many ? expectedDelta(withWindow(tracers, laterWin[0], laterWin[1]), samples, later) : NaN), [tracers, many, samples, later, laterWin]);
  const nDet = useMemo(() => planets.reduce((a, q) => a + (q.detected ? 1 : 0), 0), [planets]);

  return (
    <div className="bias-page">
      <main>
        <section className="section bias-top" aria-labelledby="bias-title">
          <header className="bias-head">
            <h1 id="bias-title">Selection bias of the HZIED radius test</h1>
            <p className="lede">
              PLATO finds large planets more easily than small ones. Can this alone make hot and cold planets look
              different? No planet here has a steam atmosphere, so every difference comes from the survey or from chance.
            </p>
          </header>
          {!pop || !src || !sum ? <div className="bias-wait" role="status">{error || 'Loading the population'}</div> : (
            <div className="bias-grid">
              <figure className="bias-fig">
                <div className="bias-bar">
                <div className="seg" role="group" aria-label="Planets shown">
                  {([['before', 'Population'], ['after', 'Detected by survey'], ['both', 'Overlay']] as const).map(([k, l]) => <button key={k} aria-pressed={stage === k} onClick={() => setStage(k)}>{l}</button>)}
                </div>
                <div className="seg" role="group" aria-label="Mean radius">
                  <button aria-pressed={!binned} onClick={() => setBinned(false)}>Mean of 2 sides</button>
                  <button aria-pressed={binned} onClick={() => { setBinned(true); setFilters((f) => ({ ...f, flux: true })); }}>30 bins in S</button>
                </div>
                </div>
                <BiasPlot pop={src} planets={planets} summary={sum} cuts={later} stage={stage} windowOnly={shown.flux} rockyOnly={shown.mass} binned={binned} tracers={tracers!} samples={samples} />
                <figcaption>
                  <span><i className="lg-dot" style={{ background: 'var(--dot)' }} /> {stage === 'before' ? 'all transiting planets' : 'detected'}</span>
                  {stage === 'both' && <span><i className="lg-dot" style={{ background: 'var(--dot-lost)' }} /> transiting, not detected</span>}
                  {stage !== 'after' && <span><i className="lg-dash" style={{ borderColor: 'var(--hot-soft)' }} /><i className="lg-dash" style={{ borderColor: 'var(--cold-soft)' }} /> mean of the population, hot and cold</span>}
                  {stage !== 'before' && <span><i className="lg-line" style={{ borderColor: 'var(--hot)' }} /><i className="lg-line" style={{ borderColor: 'var(--cold)' }} /> mean of the detected planets, hot and cold</span>}
                  {binned && shown.mass && stage !== 'before' && <span><i className="lg-line" style={{ borderColor: 'var(--warm-white)' }} /> calculated from (9)</span>}
                  <span>{binned ? '30 logarithmic flux bins, bars: standard error' : 'bands: standard error'}</span>
                  <span className="bias-hint">Drag to zoom, double-click to reset</span>
                </figcaption>
                <dl className="bias-readout">
                  <div><dt>Population, hot / cold</dt><dd>{int(sum.hot.transiting)} / {int(sum.cold.transiting)}</dd></div>
                  <div><dt>ΔR of the population</dt><dd>{sgn(sum.hot.before.mean - sum.cold.before.mean, 3)} <small>± {fmt(Math.hypot(sum.hot.before.se, sum.cold.before.se), 3)} R⊕</small></dd></div>
                  <div><dt>{shown.flux ? `Detected, ${winText}` : 'Detected, all fluxes'}</dt><dd>{nDet.toLocaleString('en-US')}</dd></div>
                  <div><dt>Detected, hot / cold</dt><dd>{int(sum.hot.detected)} / {int(sum.cold.detected)}</dd></div>
                  <div><dt>ΔR of the detected planets</dt><dd>{sgn(sum.hot.meanDet - sum.cold.meanDet, 3)} <small>± {fmt(Math.hypot(sum.hot.seDet, sum.cold.seDet), 3)} R⊕</small></dd></div>
                  {many ? <div><dt>ΔR calculated</dt><dd>{Math.abs(calc) < 5e-4 ? '0' : sgn(calc, 3)} <small>R⊕</small></dd></div> : <div><dt>Welch t-test, hot &gt; cold</dt><dd>{sum.test ? fmtSigma(sum.test.sigma) : '–'} <small>{sum.test ? `t = ${sgn(sum.test.t)}` : ''}</small></dd></div>}
                </dl>
              </figure>

              <div className="bias-ctl">
                <div className="ctl">
                  <span className="ctl-k">Detection criteria</span>
                  <div className="bias-chips">
                    <button aria-pressed={cuts.useSnr} onClick={() => set({ useSnr: !cuts.useSnr })}>S/N cut</button>
                    <button aria-pressed={cuts.useDepth} onClick={() => set({ useDepth: !cuts.useDepth })}>Depth cut (ppm)</button>
                  </div>
                </div>
                <div className={`field${cuts.useSnr ? '' : ' off'}`}>
                  <label htmlFor="b-snr">S/N threshold <b>{cuts.useSnr ? cuts.snr : 'off'}</b></label>
                  <input id="b-snr" type="range" min={0} max={40} step={0.1} value={cuts.snr} onChange={(e) => set({ snr: +e.target.value, useSnr: true })} />
                  <Chips label="S/N presets" values={[0, 5, 7.1, 10, 15, 20, 30]} current={cuts.useSnr ? cuts.snr : null} on={(v) => set({ snr: v, useSnr: true })} format={String} />
                </div>
                <div className={`field${cuts.useDepth ? '' : ' off'}`}>
                  <label htmlFor="b-ppm">Minimum transit depth <b>{cuts.useDepth ? `${cuts.ppm} ppm` : 'off'}</b></label>
                  <input id="b-ppm" type="range" min={0} max={500} step={5} value={cuts.ppm} onChange={(e) => set({ ppm: +e.target.value, useDepth: true })} />
                  <Chips label="Depth presets" values={[0, 20, 50, 80, 100, 200, 500]} current={cuts.useDepth ? cuts.ppm : null} on={(v) => set({ ppm: v, useDepth: true })} format={String} />
                </div>
                <div className="field">
                  <label htmlFor="b-yr">Observing time <b>{cuts.years} yr</b></label>
                  <input id="b-yr" type="range" min={1} max={20} step={0.5} value={cuts.years} onChange={(e) => set({ years: +e.target.value })} />
                  <Chips label="Observing time presets" values={[2, 4, 6, 8.5, 10]} current={cuts.years} on={(v) => set({ years: v })} format={(v) => `${v} yr`} />
                </div>
                <div className="bias-pair">
                  <div className="ctl">
                    <span className="ctl-k">Minimum transits</span>
                    <Chips label="Minimum number of transits" values={[0, 1, 2, 3]} current={cuts.nMin} on={(v) => set({ nMin: v })} format={String} />
                  </div>
                  <div className="ctl">
                    <span className="ctl-k">Samples</span>
                    <div className="bias-chips">
                      {BIAS_SAMPLES.map((s) => <button key={s} aria-pressed={samples[s]} onClick={() => setSamples((p) => ({ ...p, [s]: !p[s] }))}>{s}</button>)}
                    </div>
                  </div>
                </div>
                <div className="ctl">
                  <span className="ctl-k">Planets shown</span>
                  <div className="bias-chips">
                    <button aria-pressed={shown.mass} disabled={usePooled} title={usePooled ? 'The pooled realisations contain only planets of 0.5 to 5 M⊕' : undefined} onClick={() => setFilters((f) => ({ ...f, mass: !f.mass }))}>0.5 to 5 M⊕</button>
                    <button aria-pressed={filters.flux} onClick={() => setFilters((f) => ({ ...f, flux: !f.flux }))}>{fmtS(fluxWin[0])} to {fmtS(fluxWin[1])} W/m² only</button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="b-smax">Upper flux limit, hot side <b>{fmtS(fluxWin[1])} W/m²</b></label>
                  <input id="b-smax" type="range" min={2.5} max={6.302} step={0.01} value={Math.log10(fluxWin[1])} aria-valuetext={`${fmtS(fluxWin[1])} W/m²`}
                    onChange={(e) => setFluxWin([fluxWin[0], round2(10 ** +e.target.value)])} />
                  <label htmlFor="b-smin">Lower flux limit, cold side <b>{fmtS(fluxWin[0])} W/m²</b></label>
                  <input id="b-smin" type="range" min={0} max={2.4} step={0.01} value={fluxWin[0] > 0 ? Math.log10(fluxWin[0]) : 0} aria-valuetext={`${fmtS(fluxWin[0])} W/m²`}
                    onChange={(e) => setFluxWin([+e.target.value <= 0 ? 0 : round2(10 ** +e.target.value), fluxWin[1]])} />
                  <div className="bias-chips" role="group" aria-label="Flux limits">
                    {FLUX_PRESETS.map(([name, v]) => <button key={name} aria-pressed={v[0] === fluxWin[0] && v[1] === fluxWin[1]} onClick={() => setFluxWin(v)}>{name}</button>)}
                  </div>
                </div>
                <div className="ctl">
                  <span className="ctl-k">Realisation</span>
                  <Chips label="Realisation" values={Array.from({ length: pop.meta.realisations }, (_, k) => k)} current={usePooled ? null : real} on={(v) => { setReal(v); setUsePooled(false); }} format={(v) => String(v + 1)} />
                  {POOLED_META && (
                    <div className="bias-chips bias-pooled">
                      <button aria-pressed={usePooled} onClick={() => { setPooledError(''); setUsePooled((v) => !v); }}>{usePooled && !pooled ? 'Loading' : `${POOLED_META.pooled} realisations pooled`}</button>
                    </div>
                  )}
                  {pooledError && <p className="st-foot" role="alert">{pooledError}</p>}
                </div>
              </div>
            </div>
          )}
        </section>
        {pop && sum && <Explanation pop={pop} tracers={tracers!} cuts={later} hot={sum.hot} cold={sum.cold} realisations={many ? pooled.pooled! : 1} winText={winText} />}
      </main>
    </div>
  );
}

const Explanation = memo(function Explanation({ pop, tracers, cuts, hot, cold, realisations, winText }: { pop: Population; tracers: Population; cuts: Cuts; hot: SideSummary; cold: SideSummary; realisations: number; winText: string }) {
  const years = [2, 4, 8.5, 16.5];
  const table = useMemo(() => {
    const base: Cuts = { ...START, useSnr: false, useDepth: false };
    return (['P4', 'P5', 'all'] as const).map((s) => ({
      s,
      rows: ([['S/N ≥ 7.1', { useSnr: true }], ['δ ≥ 50 ppm', { useDepth: true }]] as [string, Partial<Cuts>][]).map(([name, c]) => ({
        name,
        v: years.map((y) => expectedDelta(tracers, { P1: s === 'all', P4: s !== 'P5', P5: s !== 'P4' }, { ...base, ...c, years: y })),
      })),
    }));
  }, [tracers]);
  const trend = useMemo(() => fluxTrend(tracers, { P1: true, P4: true, P5: true }, cuts, TREND_EDGES), [tracers, cuts]);
  const cutsText = [`${cuts.years} yr`, `at least ${cuts.nMin} transit${cuts.nMin !== 1 ? 's' : ''}`, cuts.useSnr && `S/N ≥ ${cuts.snr}`, cuts.useDepth && `δ ≥ ${cuts.ppm} ppm`].filter(Boolean).join(', ');
  const factors = useMemo(() => ([[0, 1, 0], [0, 0, 1], [1, 1, 1]] as const).map(([a, b, c]) => limitFactors(tracers, { P1: !!a, P4: !!b, P5: !!c }, cuts.years, cuts.nMin)), [tracers, cuts.years, cuts.nMin]);
  const ratios = useMemo(() => (['P4', 'P5'] as const).flatMap((s) => [4, 16.5].map((y) => ({ s, y, r: limitRatio(tracers, s, y, 3) }))), [tracers]);
  const rows: [string, (s: SideSummary) => string][] = [
    ['Transiting planets', (s) => String(s.transiting)],
    [`At least ${cuts.nMin} transit${cuts.nMin !== 1 ? 's' : ''}`, (s) => `${s.enough} (${share(s.enough, s.transiting)})`],
    [`With enough transits, S/N ≥ ${cuts.snr}${cuts.useSnr ? '' : ' (not applied)'}`, (s) => `${s.passSnr} (${share(s.passSnr, s.enough)})`],
    [`With enough transits, δ ≥ ${cuts.ppm} ppm${cuts.useDepth ? '' : ' (not applied)'}`, (s) => `${s.passDepth} (${share(s.passDepth, s.enough)})`],
    ['Median host radius', (s) => `${fmt(s.rStar)} R⊙`],
    ['Median radius limit, S/N', (s) => `${fmt(s.rMinSnr)} R⊕`],
    ['Median radius limit, depth', (s) => `${fmt(s.rMinDepth)} R⊕`],
    ['⟨R⟩ before S/N and depth cuts', (s) => `${fmt(s.meanAll, 3)} R⊕`],
    ['⟨R⟩ of the detected planets', (s) => `${fmt(s.meanDet, 3)} R⊕`],
  ];
  return (
    <>
      <section className="section bias-text" aria-labelledby="bias-short">
        <h2 id="bias-short">In short</h2>
        <div className="prose">
          <ul>
            <li>Hot and cold planets start out the same size, {RE('1.22')} on average.</li>
            <li>The survey misses the smallest planets. The average of what it finds is therefore larger.</li>
            <li>How small a planet can be and still be found depends on its star and its orbit. Both differ between hot and cold planets, so the two averages shift by different amounts. This difference is the selection bias Δ<i>R</i>.</li>
          </ul>
        </div>
          <div className="table-scroll">
            <table className="prov bias-table">
              <caption>Selection bias Δ<i>R</i> (hot minus cold) in R⊕, calculated for 0.5 to 5 M⊕ and three transits.</caption>
              <thead><tr><th>Sample and criterion</th>{years.map((y) => <th key={y}>{y} yr</th>)}</tr></thead>
              <tbody>
                {table.flatMap(({ s, rows: rr }) => rr.map((r, k) => (
                  <tr key={s + r.name} className={k === 0 ? 'first' : ''}><td><b>{k === 0 ? (s === 'all' ? 'P1 + P4 + P5' : s) : ''}</b> {r.name}</td>{r.v.map((d, j) => <td key={j}>{Math.abs(d) < 5e-4 ? '0' : sgn(d, 3)}</td>)}</tr>
                )))}
              </tbody>
            </table>
          </div>
        <div className="prose bias-after">
          <p>With the S/N cut the bias is small. With a cut at 50 ppm it reaches {RE('+0.07')} and has the same sign as a real HZIED.</p>
        </div>
      </section>

      <section className="section bias-text" aria-labelledby="bias-detect">
        <h2 id="bias-detect">When is a planet found?</h2>
        <div className="prose">
          <p>It has to pass one of two cuts. Either the transit is deep enough,</p>
          <Eq num="1">{row(i('δ'), o('='), sup(paren(frac(Rp, Rst)), n(2)), o('≥'), dmin, o(','))}</Eq>
          <p>or it stands out from the noise of the star:</p>
          <Eq num="2">{row(SN, o('='), frac(row(i('δ'), Dfun), NSR), sqrt(i('η'), Ntr, frac(T14, row(n(1), unit('h')))), o('≥'), qmin)}</Eq>
          <p>In both cases we ask for at least three transits during the observing time <M>{i('T')}</M>:</p>
          <Eq num="3">{row(i('P'), o('≤'), frac(i('T'), Nmin), o(','), gap, Nmin, o('='), n(3))}</Eq>
          <p className="symbols"><M>{NSR}</M>: noise of the star in one hour. <M>{Ntr}</M>, <M>{T14}</M>: number and duration of the transits. <M>{Dfun}</M>: limb darkening, 1.25 for a central transit. <M>{row(i('η'), o('='), n('0.93'))}</M>: usable share of the data. The S/N is the one used in our pipeline.</p>
        </div>
      </section>

      <section className="section bias-text" aria-labelledby="bias-limit">
        <h2 id="bias-limit">What is the smallest planet we can find?</h2>
        <div className="prose">
          <p>Solving each cut for the planet radius gives a limit for every star and orbit. For the depth cut it is</p>
          <Eq num="4">{row(Rdepth, o('='), n('0.77'), unit('R⊕'), gapS, under(rel(Rst, sub(i('R'), o('⊙'))), 'host star'), o('×'), under(pw(rel(dmin, row(n(50), unit('ppm'))), '1/2'), 'threshold'))}</Eq>
          <p>and for the S/N cut</p>
          <Eq num="5">{`<mtable displaystyle="true" columnalign="left" rowspacing="0.9em"><mtr><mtd>${row(Rsn, o('≈'), n('1.10'), unit('R⊕'), gapS, under(row(rel(Rst, sub(i('R'), o('⊙'))), pw(rel(Teff, row(n(5778), unit('K'))), '1/2'), pw(rel(NSR, row(n(129), unit('ppm'))), '1/2')), 'host star'))}</mtd></mtr><mtr><mtd>${row('<mspace width="3em"/>', o('×'), under(row(pwm(rel(Sabs, row(n(280), unit('W/m²'))), '1/8'), pwm(row(o('('), n(1), o('−'), sup(i('b'), n(2)), o(')')), '1/8'), pwm(Db, '1/2')), 'orbit'), o('×'), under(pwm(rel(i('T'), row(n(4), unit('yr'))), '1/4'), 'survey'), o('×'), under(pw(rel(qmin, n('7.1')), '1/2'), 'threshold'))}</mtd></mtr></mtable>`}</Eq>
          <ul>
            <li><b>Larger star:</b> the same planet blocks a smaller part of it. Both limits go up.</li>
            <li><b>Colder planet:</b> it spends less of its time in front of the star. Only the S/N limit goes up.</li>
            <li><b>Longer survey:</b> more transits, less noise. Only the S/N limit goes down.</li>
          </ul>
        </div>
        <LimitPlot cuts={cuts} rsun={pop.meta.rsun_in_rearth} />
        <div className="prose">
          <p>Three transits also set a lowest flux, which is higher for large and hot stars:</p>
          <Eq num="6">{row(Sabs, o('≥'), n(162), unit('W/m²'), gapS, pw(rel(Rst, sub(i('R'), o('⊙'))), '2'), pw(rel(Teff, row(n(5778), unit('K'))), '4'), pwm(rel(Mst, sub(i('M'), o('⊙'))), '2/3'), pw(rel(Nmin, n(3)), '4/3'), pwm(rel(i('T'), row(n(4), unit('yr'))), '4/3'))}</Eq>
          <p>A star like the Sun shows no planets below 162 W/m² after four years. The cold side then consists mostly of planets around small stars.</p>
        </div>
        <details className="more">
          <summary>Where (5) comes from</summary>
          <div className="prose">
            <p>The number of transits depends on when the first one happens (<M>{t1}</M>), their duration on the orbit (Winn 2010), and the depth on the limb darkening with <M>{row(i('u'), o('='), n('0.6'))}</M>:</p>
          <Eq num="A1">{row(Ntr, o('='), floor(frac(row(i('T'), o('−'), t1), i('P'))), o('+'), n(1))}</Eq>
          <Eq num="A2">{row(T14, o('='), frac(i('P'), i('π')), t('arcsin'), o('&#8289;'), paren(frac(row(Rst), i('a')), frac(sqrt(sup(row(o('('), n(1), o('+'), i('k'), o(')')), n(2)), o('−'), sup(i('b'), n(2))), row(t('sin'), o('&#8289;'), '<mspace width="0.15em"/>', i('i')))), frac(sqrt(n(1), o('−'), sup(i('e'), n(2))), row(n(1), o('+'), i('e'), '<mspace width="0.15em"/>', t('sin'), o('&#8289;'), '<mspace width="0.15em"/>', i('ω'))))}</Eq>
          <Eq num="A3">{row(Dfun, o('='), frac(row(n(1), o('−'), i('u'), paren(n(1), o('−'), sqrt(n(1), o('−'), sup(i('b'), n(2))))), row(n(1), o('−'), i('u'), o('/'), n(3))), gap, i('D'), '<mo stretchy="false">(</mo>', n(0), '<mo stretchy="false">)</mo>', o('='), n('1.25'))}</Eq>
            <p>Solving (2) for the radius gives the limit that the simulation uses:</p>
          <Eq num="A4">{row(Rsn, o('='), Rst, sup(paren(frac(row(qmin, NSR), row(Dfun))), n('1/2')), sup(paren(i('η'), Ntr, frac(T14, row(n(1), unit('h')))), row(o('−'), n('1/4'))))}</Eq>
            <p>On average there are <M>{row(i('T'), o('/'), i('P'))}</M> transits. For a circular orbit the total time in transit is the observing time times the part of the orbit in front of the star,</p>
          <Eq num="A5">{row(Ntr, T14, o('≈'), frac(i('T'), i('π')), '<mspace width="0.2em"/>', frac(Rst, i('a')), sqrt(sup(row(o('('), n(1), o('+'), i('k'), o(')')), n(2)), o('−'), sup(i('b'), n(2))))}</Eq>
            <p>and the flux tells us how large the star appears from the planet:</p>
          <Eq num="A6">{row(frac(Rst, i('a')), o('∝'), frac(sup(Sabs, n('1/2')), sup(Teff, n(2))), gap, t('and'), gap, Ntr, T14, o('∝'), i('T'), frac(sup(Sabs, n('1/2')), sup(Teff, n(2))), sup(row(o('('), n(1), o('−'), sup(i('b'), n(2)), o(')')), n('1/2')))}</Eq>
            <p>Put together, with all constants (NSR as a plain number, <M>{i('T')}</M> in hours):</p>
          <Eq num="A7">{`<mtable displaystyle="true" columnalign="left" rowspacing="0.9em"><mtr><mtd>${row(Rsn, o('≈'), Rst, gapS, under(sup(brack(qmin, NSR, gapS, frac(row(n(1), o('−'), i('u'), o('/'), n(3)), row(n(1), o('−'), i('u'), paren(n(1), o('−'), sqrt(n(1), o('−'), sup(i('b'), n(2))))))), n('1/2')), 'threshold, noise, limb darkening'))}</mtd></mtr><mtr><mtd>${row('<mspace width="3em"/>', o('×'), under(sup(brack(frac(row(i('π'), o('×'), n(1), unit('h')), row(i('η'), i('T'))), gapS, frac(row(n(1), unit('au')), sub(i('R'), o('⊙'))), pw(rel(Teff, row(n(5778), unit('K'))), '2'), pw(rel(row(n(238), unit('W/m²')), Sabs), '1/2'), frac(n(1), sqrt(n(1), o('−'), sup(i('b'), n(2))))), n('1/4')), 'total time in transit'))}</mtd></mtr></mtable>`}</Eq>
            <p>For the Sun at 280 W/m² after four years this is 0.0271 × 0.372 solar radii, or {RE('1.10')}.</p>
          </div>
        </details>
        <details className="more">
          <summary>Which parameter does what</summary>
          <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>The last three columns give the factor from hot to cold ({cuts.years} yr). Above 1, small planets are harder to find on the cold side.</caption>
            <thead><tr><th>Parameter</th><th>Depth limit</th><th>S/N limit</th><th>Lowest flux (6)</th><th>Factor P4</th><th>Factor P5</th><th>Factor all</th></tr></thead>
            <tbody>
              {([
                ['Stellar radius', 'R⋆', 'R⋆', 'R⋆²', (f: LimitFactors) => f.rStar],
                ['Stellar temperature', '', 'T_eff^1/2', 'T_eff^4', (f: LimitFactors) => f.teff],
                ['Stellar noise', '', 'NSR^1/2', '', (f: LimitFactors) => f.nsr],
                ['Absorbed flux', '', 'S^−1/8', '', (f: LimitFactors) => f.flux],
                ['Stellar mass', '', '', 'M⋆^−2/3', null],
                ['Observing time', '', 'T^−1/4', 'T^−4/3', null],
                ['Threshold', 'δ_min^1/2', '(S/N)_min^1/2', 'N_min^4/3', null],
                ['Product', '', '', '', (f: LimitFactors) => f.product],
                ['Full S/N limit (A4)', '', '', '', (f: LimitFactors) => f.full],
              ] as [string, string, string, string, ((f: LimitFactors) => number) | null][]).map(([name, d, q, low, f]) => (
                <tr key={name} className={name === 'Product' ? 'first' : ''}>
                  <td>{name}</td>{[d, q, low].map((c, k) => <td key={k}><Pow s={c} /></td>)}
                  {factors.map((v, k) => <td key={`f${k}`}>{f ? fmt(f(v)) : ''}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          <div className="table-scroll">
          <table className="prov bias-table">
            <caption>Smallest planet that can be found around three example stars, with the settings chosen above.</caption>
            <thead><tr><th>Star</th><th>S<sub>abs</sub> [W/m²]</th><th>Period</th><th>Transits</th><th>T<sub>14</sub></th><th>Limit from S/N</th><th>Limit from depth</th></tr></thead>
            <tbody>
              {HOSTS.flatMap((h) => [2000, 280, 100].map((S, k) => {
                const l = limitsAt(h, S, cuts, pop.meta);
                return (
                  <tr key={h.name + S} className={k === 0 ? 'first' : ''}>
                    <td>{k === 0 ? <>{h.name}<small>{h.note}, {h.R} R⊙</small></> : ''}</td>
                    <td>{S}</td><td>{l.P < 100 ? l.P.toFixed(1) : l.P.toFixed(0)} d</td><td>{l.n.toFixed(l.n < 10 ? 1 : 0)}</td><td>{l.T14.toFixed(1)} h</td>
                    <td>{l.rSnr === null || !Number.isFinite(l.rSnr) ? 'too few transits' : `${l.rSnr.toFixed(2)} R⊕`}</td><td>{l.rDepth.toFixed(2)} R⊕</td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
        </details>
      </section>

      <section className="section bias-text" aria-labelledby="bias-star">
        <h2 id="bias-star">Example: 100 planets around one star</h2>
        <div className="prose">
          <p>We take one star of the P5 sample and let Bioverse draw 100 rocky planets around it, from 10,000 down to 10 W/m². Radius and flux are independent, so hot and cold planets have the same size on average. Each new draw scatters around that.</p>
          <p>Switch on the window and then the survey. With the S/N cut the limit rises towards cold planets, small cold planets are lost, and the detected cold planets look larger. The limit at 50 ppm is flat and treats both sides alike.</p>
        </div>
        <StarExample rsun={pop.meta.rsun_in_rearth} />
        <div className="prose">
          <p className="symbols">Here we check the third transit of each planet with its own first transit time (A1). Planets with periods between a third and half of the survey are found only if the first transit comes early enough. The occurrence rates are extrapolated to long periods.</p>
          <h3 id="bias-norm">Correcting the radii</h3>
          <p>The survey only cuts off the small planets. Above the limit nothing changes. For each detected planet we therefore ask where it lies between the smallest radius the survey can see at its flux and the largest radius of the test, 1.66 R⊕:</p>
          <Eq num="E1">{row(i('u'), o('='), frac(row(t('ln'), o('&#8289;'), o('('), i('R'), o('/'), sub(i('R'), t('min')), o(')')), row(t('ln'), o('&#8289;'), o('('), sub(i('R'), t('max')), o('/'), sub(i('R'), t('min')), o(')'))))}</Eq>
          <p>A planet at the limit has <M>{row(i('u'), o('='), n(0))}</M>, the largest one <M>{row(i('u'), o('='), n(1))}</M>. We then stretch this position back to the full range, which starts at 0.87 R⊕:</p>
          <Eq num="E2">{row(sub(i('R'), t('norm')), o('='), n('0.87'), unit('R⊕'), gapS, sup(paren(frac(n('1.66'), n('0.87'))), i('u')))}</Eq>
          <p>Without a HZIED, hot and cold planets then have the same radius distribution again, the one from before the survey.</p>
        </div>
        <NormalisedRadius rsun={pop.meta.rsun_in_rearth} />
        <div className="prose">
          <p>Switch on the HZIED. With the S/N cut the selection hides it in the detected radii. In the normalised radii the hot planets are larger, as they should be. The difference is a bit smaller than the 10 % we put in, because some small hot planets are found only thanks to their inflation.</p>
          <p className="symbols">Limits below 0.87 R⊕ are set to 0.87 R⊕. The logarithm belongs to the radii drawn by Bioverse, which follow 1/R. For another distribution the formula changes, so for real planets the distribution has to be assumed or estimated.</p>
          <h3 id="bias-stack">The same for all PLATO stars, 1000 surveys</h3>
          <p>Now every star has its own size and noise, so every planet gets its own limit, which follows from its measured S/N:</p>
          <Eq num="E3">{row(subsup(i('R'), t('min'), t('S/N')), o('='), i('R'), sqrt(frac(n('7.1'), t('S/N'))))}</Eq>
          <p>We simulate 1000 PLATO surveys without a HZIED. Around M dwarfs (P4) the detected cold planets look about 2 % larger than the hot ones. After the normalisation both sides agree and lie at the mean from before the survey.</p>
        </div>
        <SurveyStack />
        <div className="prose">
          <p>Switch to one survey: the difference is then mostly chance, because only about 14 cold planets are found in P4 and 26 in all samples. The correction removes the bias, not this scatter. To detect a HZIED we still need more cold planets or planet masses.</p>
          <p className="symbols">Radius errors of 3 % and flux errors of 5 % are included. The third transit is counted from its own time. Planets with a limit above 1.5 R⊕ (about 1 %) are left out of the normalised sample, because their visible range is too short.</p>
        </div>
      </section>

      <section className="section bias-text" aria-labelledby="bias-who">
        <h2 id="bias-who">What does this do to the average radius?</h2>
        <div className="prose">
          <p>The planet radii follow <a href="https://doi.org/10.3847/1538-3881/ac8fea" target="_blank" rel="noopener">Bergsten et al. (2022)</a>. Between 0.5 and 5 M<sub>⊕</sub> small planets are more common, <M>{row(fR, o('∝'), n(1), o('/'), i('R'))}</M>, and this holds for every star and orbit. Before the survey there is no step at the threshold (left). Afterwards both averages are higher (right).</p>
        </div>
        <FluxStep pop={pop} tracers={tracers} cuts={cuts} />
        <div className="prose bias-after">
          <p>Let <M>{CR}</M> be the share of stars and orbits around which a planet of radius <M>{i('R')}</M> would be found. The average radius of the detected planets is</p>
          <Eq num="7">{row(avg('det'), o('='), frac(row(o('∫'), i('R'), fR, CR, dR), row(o('∫'), fR, CR, dR)))}</Eq>
          <p><M>{fR}</M> is the same on both sides, <M>{CR}</M> is not. This alone gives a difference:</p>
          <Eq num="8">{row(t('Δ'), i('R'), o('='), avg('hot'), o('−'), avg('cold'))}</Eq>
        </div>
        <BeforeAfter pop={tracers} cuts={cuts} />
        <div className="prose bias-after">
          <ul>
            <li><b>P4, the orbit decides.</b> Hot and cold planets have the same kind of star. Cold planets are harder to find, more small ones are missing there, and Δ<i>R</i> = {RE('−0.03')}.</li>
            <li><b>P5, the star decides.</b> After four years the cold planets orbit smaller stars (0.83 instead of 1.38 R<sub>⊙</sub>). Small planets are easier to find there, and Δ<i>R</i> is positive: {RE('+0.01')} with the S/N cut, {RE('+0.07')} with 50 ppm.</li>
            <li><b>Longer surveys</b> also find cold planets around larger stars. The effect of the star then fades.</li>
          </ul>
        </div>
        <details className="more">
          <summary>More on the calculation</summary>
          <div className="prose">
            <p>The ratio of the limits on the two sides separates star and orbit:</p>
          <Eq num="A8">{row(frac(subsup(i('R'), row(t('min'), o(','), t('cold')), t('S/N')), subsup(i('R'), row(t('min'), o(','), t('hot')), t('S/N'))), o('≈'), under(frac(sub(row(o('('), sup(Rst, n('3/4')), sup(Lst, n('1/8')), sup(NSR, n('1/2')), o(')')), t('cold')), sub(row(o('('), sup(Rst, n('3/4')), sup(Lst, n('1/8')), sup(NSR, n('1/2')), o(')')), t('hot'))), 'host star'), o('×'), under(sup(paren(frac(sub(i('S'), t('hot')), sub(i('S'), t('cold')))), n('1/8')), 'orbit'))}</Eq>
          </div>
          <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>Cold-to-hot ratio of the radius limits, from (A8) and from the full limits.</caption>
            <thead><tr><th>Sample</th><th>Time</th><th>Host factor</th><th>Orbit factor</th><th>Product</th><th>Full S/N limit</th><th>Depth limit</th></tr></thead>
            <tbody>
              {ratios.map(({ s, y, r }) => (
                <tr key={s + y} className={y === 4 ? 'first' : ''}><td><b>{y === 4 ? s : ''}</b></td><td>{y} yr</td><td>{fmt(r.host)}</td><td>{fmt(r.orbit)}</td><td>{fmt(r.host * r.orbit)}</td><td>{fmt(r.limit)}</td><td>{fmt(r.depth)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
          <div className="prose bias-after">
            <p>With the average radius <M>{i('μ')}</M> before the survey, the shift of each side is a covariance. Large planets are easier to find, so it is never negative:</p>
          <Eq num="A9">{row(avg('det'), o('−'), i('μ'), o('='), frac(row(o('∫'), o('('), i('R'), o('−'), i('μ'), o(')'), fR, CR, dR), row(o('∫'), fR, CR, dR)), o('='), frac(row(t('Cov'), o('('), i('R'), o(','), i('C'), o(')')), row(o('⟨'), i('C'), o('⟩'))))}</Eq>
          </div>
          <div className="table-scroll">
            <table className="prov bias-table">
              <caption>Planets with the settings chosen above, {winText}, {realisations > 1 ? `${realisations} realisations` : 'one realisation'}.</caption>
              <thead><tr><th /><th className="hot">Hot</th><th className="cold">Cold</th></tr></thead>
              <tbody>{rows.map(([k, f]) => <tr key={k}><td>{k}</td><td>{f(hot)}</td><td>{f(cold)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="section bias-text" aria-labelledby="bias-flux">
        <h2 id="bias-flux">Can it look like a HZIED?</h2>
        <div className="prose">
          <p>The same calculation works at every flux. With the limits <M>{xj}</M> of all stars and orbits near <M>{i('S')}</M>, and radii from <M>{Ra}</M> = 0.87 to <M>{Rb}</M> = {RE('1.66')}:</p>
          <Eq num="9">{row(sub(row(o('⟨'), i('R'), o('⟩')), t('det')), atS, o('='), frac(row(sub(o('∑'), i('j')), o('('), Rb, o('−'), xj, o(')')), row(sub(o('∑'), i('j')), t('ln'), o('&#8289;'), o('('), Rb, o('/'), xj, o(')'))), gap, xj, o('='), t('min'), o('&#8289;'), o('('), t('max'), o('&#8289;'), o('('), sub(i('R'), row(t('min'), o(','), i('j'))), o(','), Ra, o(')'), o(','), Rb, o(')'))}</Eq>
          <p>This is the black line in the first figure when "30 bins in S" is selected.</p>
          <ul>
            <li><b>S/N cut:</b> no. The average stays between 1.28 and {RE('1.30')} on both sides of the threshold.</li>
            <li><b>50 ppm cut:</b> yes. After four years the average drops from 1.28 to {RE('1.22')} between 800 and 200 W/m², right at the threshold. This is where the large stars no longer reach three transits.</li>
          </ul>
          <p>The observing time tells the two apart. The false step moves as <M>{sup(i('T'), row(o('−'), n('4/3')))}</M>: it lies near 1000 W/m² after two years, 400 after four and 150 after 8.5. A real HZIED stays at 280 W/m².</p>
        </div>
        <details className="more">
          <summary>Numbers for each flux range</summary>
          <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>All samples with the settings chosen above ({cutsText}). Host and orbit factor are relative to the first row.</caption>
            <thead><tr><th>S<sub>abs</sub> [W/m²]</th><th>Enough transits</th><th>Median R⋆</th><th>Host factor</th><th>Orbit factor</th><th>Median limit</th><th>⟨R⟩ detected</th></tr></thead>
            <tbody>
              {trend.map((b) => (
                <tr key={b.hi}><td>{fmtS(b.hi)} to {fmtS(b.lo)}</td><td>{share(b.share, 1)}</td><td>{fmt(b.rStar)} R⊙</td><td>{fmt(b.host / trend[0].host)}</td><td>{fmt(b.orbit / trend[0].orbit)}</td><td>{Number.isFinite(b.limit) ? `${fmt(b.limit)} R⊕` : 'none'}</td><td>{fmt(b.mean, 3)} R⊕</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        </details>
        <details className="more">
          <summary>What the simulation assumes</summary>
          <div className="prose">
            <ul>
              <li>Bioverse planets around the P1, P4 and P5 stars in LOPS2, periods from 2 to 2500 days. Beyond 500 days the occurrence rates are extrapolated.</li>
              <li>Constant noise at the level of the start of the mission. No stellar variability and no errors on the measured radii. Grazing transits are left out.</li>
              <li>The calculated values use the stars and orbits of 100 realisations. One realisation has only about 20 detected cold planets after four years, so its Δ<i>R</i> is uncertain by about {RE('0.05')}.</li>
              <li>Without the mass filter the first figure also shows larger planets. Their share depends on star and orbit, and the population itself then differs: {RE('2.03')} (hot) and {RE('2.09')} (cold).</li>
            </ul>
          </div>
        </details>
      </section>
    </>
  );
});


const RE = (x: string) => <span className="re">{x}<span> R</span><sub>⊕</sub></span>;
const Teff = sub(i('T'), t('eff'));
const gapS = '<mspace width="0.35em"/>';
const brack = (...a: string[]) => row('<mo stretchy="true">[</mo>', ...a, '<mo stretchy="true">]</mo>');
const rel = (a: string, b: string) => paren(frac(a, b));
const pw = (a: string, e: string) => sup(a, n(e));
const pwm = (a: string, e: string) => sup(a, row(o('−'), n(e)));
/** "T_eff^1/2" → T with subscript and superscript. */
function Pow({ s }: { s: string }) {
  const [base, exp] = s.split('^'), [a, b] = base.split('_');
  return <>{a}{b && <sub>{b}</sub>}{exp && <sup>{exp}</sup>}</>;
}
const t1 = sub(i('t'), n(1));
const Dfun = `${i('D')}<mo stretchy="false">(</mo>${i('b')}<mo stretchy="false">)</mo>`;
const Db = paren(frac(row(Dfun), n('1.25')));
const atS = `<mo stretchy="false">(</mo>${i('S')}<mo stretchy="false">)</mo>`;
const xj = sub(i('x'), i('j'));
const Ra = sub(i('R'), i('a'));
const Rb = sub(i('R'), i('b'));
const fR = row(i('f'), o('('), i('R'), o(')'));
const CR = row(i('C'), o('('), i('R'), o(')'));
const dR = row('<mspace width="0.15em"/>', t('d'), i('R'));
const avg = (s: string) => sub(row(o('⟨'), i('R'), o('⟩')), t(s));
const under = (body: string, label: string) => `<munder><munder accentunder="true">${row(body)}<mo stretchy="true">⏟</mo></munder><mtext>${label}</mtext></munder>`;
