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
  const winText = `${fmtS(laterWin[0])} to ${fmtS(laterWin[1])} W m⁻²`;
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
            <h1 id="bias-title">Selection bias of the radius test</h1>
            <p className="lede">
              None of these simulated planets has a steam atmosphere. The detection criteria alone can still give the hot
              and the cold planets different mean radii.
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
                  <span><i className="lg-dot" style={{ background: '#e2e8f2' }} /> {stage === 'before' ? 'all transiting planets' : 'detected'}</span>
                  {stage === 'both' && <span><i className="lg-dot" style={{ background: '#f6ce78' }} /> transiting, not detected</span>}
                  {stage !== 'after' && <span><i className="lg-dash" style={{ borderColor: 'var(--hot-soft)' }} /><i className="lg-dash" style={{ borderColor: 'var(--cold-soft)' }} /> mean of the population, hot and cold</span>}
                  {stage !== 'before' && <span><i className="lg-line" style={{ borderColor: 'var(--hot)' }} /><i className="lg-line" style={{ borderColor: 'var(--cold)' }} /> mean of the detected planets, hot and cold</span>}
                  {binned && shown.mass && stage !== 'before' && <span><i className="lg-line" style={{ borderColor: 'var(--warm-white)' }} /> calculated from (23)</span>}
                  <span>{binned ? '30 logarithmic flux bins, bars: standard error' : 'bands: standard error'}</span>
                  <span className="bias-hint">Drag to zoom, double-click to reset</span>
                </figcaption>
                <dl className="bias-readout">
                  <div><dt>Population, hot / cold</dt><dd>{int(sum.hot.transiting)} / {int(sum.cold.transiting)}</dd></div>
                  <div><dt>ΔR of the population</dt><dd>{sgn(sum.hot.before.mean - sum.cold.before.mean, 3)} <small>± {fmt(Math.hypot(sum.hot.before.se, sum.cold.before.se), 3)} R⊕</small></dd></div>
                  <div><dt>{shown.flux ? `Detected, ${winText}` : 'Detected, all fluxes'}</dt><dd>{nDet.toLocaleString('en-US')}</dd></div>
                  <div><dt>Detected, hot / cold</dt><dd>{int(sum.hot.detected)} / {int(sum.cold.detected)}</dd></div>
                  <div><dt>ΔR of the detected planets</dt><dd>{sgn(sum.hot.meanDet - sum.cold.meanDet, 3)} <small>± {fmt(Math.hypot(sum.hot.seDet, sum.cold.seDet), 3)} R⊕</small></dd></div>
                  {many ? <div><dt>ΔR calculated from (19)</dt><dd>{Math.abs(calc) < 5e-4 ? '0' : sgn(calc, 3)} <small>R⊕</small></dd></div> : <div><dt>Welch t-test, hot &gt; cold</dt><dd>{sum.test ? fmtSigma(sum.test.sigma) : '–'} <small>{sum.test ? `t = ${sgn(sum.test.t)}` : ''}</small></dd></div>}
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
                    <button aria-pressed={filters.flux} onClick={() => setFilters((f) => ({ ...f, flux: !f.flux }))}>{fmtS(fluxWin[0])} to {fmtS(fluxWin[1])} W m⁻² only</button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="b-smax">Upper flux limit, hot side <b>{fmtS(fluxWin[1])} W m⁻²</b></label>
                  <input id="b-smax" type="range" min={2.5} max={6.302} step={0.01} value={Math.log10(fluxWin[1])} aria-valuetext={`${fmtS(fluxWin[1])} W m⁻²`}
                    onChange={(e) => setFluxWin([fluxWin[0], round2(10 ** +e.target.value)])} />
                  <label htmlFor="b-smin">Lower flux limit, cold side <b>{fmtS(fluxWin[0])} W m⁻²</b></label>
                  <input id="b-smin" type="range" min={0} max={2.4} step={0.01} value={fluxWin[0] > 0 ? Math.log10(fluxWin[0]) : 0} aria-valuetext={`${fmtS(fluxWin[0])} W m⁻²`}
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
    ['Median host radius', (s) => `${fmt(s.rStar)} R☉`],
    ['Median radius limit, S/N', (s) => `${fmt(s.rMinSnr)} R⊕`],
    ['Median radius limit, depth', (s) => `${fmt(s.rMinDepth)} R⊕`],
    ['⟨R⟩ before S/N and depth cuts', (s) => `${fmt(s.meanAll, 3)} R⊕`],
    ['⟨R⟩ of the detected planets', (s) => `${fmt(s.meanDet, 3)} R⊕`],
  ];
  const pow = (a: string, e: string) => sup(a, n(e));
  return (
    <>
      <section className="section bias-text" aria-labelledby="bias-detect">
        <h2 id="bias-detect">When a planet counts as detected</h2>
        <div className="prose">
          <h3>Transit depth</h3>
          <p>A planet of radius <M>{Rp}</M> blocks a fraction of the stellar disc that depends only on the radius ratio. The depth cut uses this geometric depth.</p>
          <Eq num={1}>{row(i('δ'), o('='), sup(paren(frac(Rp, Rst)), n(2)), o('='), n(83.9), unit('ppm'), o('×'), sup(paren(frac(Rp, sub(i('R'), o('⊕')))), n(2)), sup(paren(frac(Rst, sub(i('R'), o('☉')))), row(o('−'), n(2))))}</Eq>
          <p>An Earth in front of the Sun gives 84 ppm. In front of an M dwarf of 0.5 R☉ the same planet gives 335 ppm, and in front of a star of 1.5 R☉ only 37 ppm.</p>

          <h3>Number and duration of transits</h3>
          <p>The first transit occurs a time <M>{t1}</M> after the start of the observations, with <M>{row(n(0), o('≤'), t1, o('<'), i('P'))}</M> given by the position of the planet on its orbit. During the observing time <M>{i('T')}</M> a planet with period <M>{i('P')}</M> then transits</p>
          <Eq num={2}>{row(Ntr, o('='), floor(frac(row(i('T'), o('−'), t1), i('P'))), o('+'), n(1), '<mspace width="0.4em"/><mtext>times, with</mtext><mspace width="0.8em"/>', i('P'), o('≤'), frac(i('T'), Nmin))}</Eq>
          <p>The second condition guarantees at least <M>{Nmin}</M> transits (three by default) for every <M>{t1}</M>. Each transit lasts (Winn 2010)</p>
          <Eq num={3}>{row(T14, o('='), frac(i('P'), i('π')), t('arcsin'), o('&#8289;'), paren(frac(row(Rst), i('a')), frac(sqrt(sup(row(o('('), n(1), o('+'), i('k'), o(')')), n(2)), o('−'), sup(i('b'), n(2))), row(t('sin'), o('&#8289;'), '<mspace width="0.15em"/>', i('i')))), frac(sqrt(n(1), o('−'), sup(i('e'), n(2))), row(n(1), o('+'), i('e'), '<mspace width="0.15em"/>', t('sin'), o('&#8289;'), '<mspace width="0.15em"/>', i('ω'))))}</Eq>
          <p>with <M>{row(i('k'), o('='), Rp, o('/'), Rst)}</M>, impact parameter <M>{i('b')}</M>, semi-major axis <M>{i('a')}</M>, inclination <M>{i('i')}</M>, eccentricity <M>{i('e')}</M> and argument of periastron <M>{i('ω')}</M>.</p>

          <h3>Signal-to-noise ratio</h3>
          <p>The S/N is the one of the simulation pipeline. Because of limb darkening, a planet in front of the centre of the star blocks more light than (1). With linear limb darkening (coefficient <M>{row(i('u'), o('='), n('0.6'))}</M>) the depth in mid-transit is <M>{row(i('δ'), Dfun)}</M> with</p>
          <Eq num="4a">{row(Dfun, o('='), frac(row(n(1), o('−'), i('u'), paren(n(1), o('−'), sqrt(n(1), o('−'), sup(i('b'), n(2))))), row(n(1), o('−'), i('u'), o('/'), n(3))), gap, i('D'), '<mo stretchy="false">(</mo>', n(0), '<mo stretchy="false">)</mo>', o('='), n('1.25'))}</Eq>
          <p>The PLATO Input Catalogue lists a noise-to-signal ratio NSR for every star, the photometric noise in ppm after one hour of observation. It includes random and systematic noise at the beginning of the mission. The noise averages down with the square root of the time observed in transit. This time is <M>{row(i('η'), Ntr, T14)}</M>, where <M>{row(i('η'), o('='), n('0.93'))}</M> is the usable fraction of the data:</p>
          <Eq num="4b">{row(SN, o('='), frac(row(i('δ'), Dfun), NSR), sqrt(i('η'), Ntr, frac(T14, row(n(1), unit('h')))), o('≥'), qmin)}</Eq>
          <p>No term in (4b) limits the S/N for many transits. It grows with <M>{sqrt(Ntr)}</M>. Systematic errors that are common to all transits limit the precision of the measured radius, but they do not prevent a detection. The default threshold is 7.1. The depth cut ignores the noise. Besides the transit requirement (2), it asks only for</p>
          <Eq num={5}>{row(i('δ'), o('≥'), dmin)}</Eq>
        </div>
      </section>

      <section className="section bias-text" aria-labelledby="bias-limit">
        <h2 id="bias-limit">The smallest detectable planet</h2>
        <div className="prose">
          <p>Both cuts can be solved for the planet radius. Every star and orbit then has a radius limit, and planets below it drop out of the plot.</p>
          <h3>Depth cut</h3>
          <Eq num={6}>{row(Rdepth, o('='), Rst, sqrt(dmin), o('='), n(0.77), sub(i('R'), o('⊕')), frac(Rst, sub(i('R'), o('☉'))), sqrt(frac(dmin, row(n(50), unit('ppm')))))}</Eq>
          <p>The limit contains the stellar radius and nothing else. Orbit, observing time and brightness enter only through the transit requirement (2), so a longer survey does not recover a planet that is too shallow.</p>
          <h3>S/N cut</h3>
          <Eq num={7}>{row(Rsn, o('='), Rst, sup(paren(frac(row(qmin, NSR), row(Dfun))), n('1/2')), sup(paren(i('η'), Ntr, frac(T14, row(n(1), unit('h')))), row(o('−'), n('1/4'))))}</Eq>
          <p>To see how this depends on the flux, take the mean number of transits, <M>{row(Ntr, o('≈'), i('T'), o('/'), i('P'))}</M>, and a circular orbit. The total time in transit is then the observing time multiplied by the fraction of the orbit spent in front of the star,</p>
          <Eq num={8}>{row(Ntr, T14, o('≈'), frac(i('T'), i('π')), '<mspace width="0.2em"/>', frac(Rst, i('a')), sqrt(sup(row(o('('), n(1), o('+'), i('k'), o(')')), n(2)), o('−'), sup(i('b'), n(2))))}</Eq>
          <p>and the absorbed flux fixes the orbital distance, with 238 W m⁻² for the Earth (global mean, albedo 0.3):</p>
          <Eq num={9}>{row(Sabs, o('='), n(238), unit('W m⁻²'), frac(row(Lst, o('/'), sub(i('L'), o('☉'))), sup(row(o('('), i('a'), o('/'), unit('au'), o(')')), n(2))))}</Eq>
          <p>Inserting (8) and (9) into (7) gives</p>
          <Eq num={10}>{row(Rsn, o('∝'), `<munder><munder accentunder="true">${row(pow(Rst, '3/4'), pow(Lst, '1/8'), pow(NSR, '1/2'))}<mo stretchy="true">⏟</mo></munder><mtext>host star</mtext></munder>`, '<mspace width="0.5em"/>', `<munder><munder accentunder="true">${sup(Sabs, row(o('−'), n('1/8')))}<mo stretchy="true">⏟</mo></munder><mtext>orbit</mtext></munder>`, '<mspace width="0.5em"/>', sup(i('T'), row(o('−'), n('1/4'))), '<mspace width="0.3em"/>', Q12)}</Eq>
          <p>The stellar mass cancels. The exponents are small for the orbit and the observing time: from 2000 to 100 W m⁻² the limit rises by a factor of 1.45, and doubling the observing time lowers it by 16 %.</p>
          <h3>Transit requirement</h3>
          <p>Condition (2) means <M>{row(i('P'), o('≤'), i('T'), o('/'), Nmin)}</M>. With Kepler's third law and (9) this is a lower limit on the flux,</p>
          <Eq num={11}>{row(Sabs, o('≥'), n(238), unit('W m⁻²'), frac(row(Lst, o('/'), sub(i('L'), o('☉'))), sup(row(o('('), Mst, o('/'), sub(i('M'), o('☉')), o(')')), n('2/3'))), sup(paren(frac(row(Nmin, o('×'), n(1), unit('yr')), i('T'))), n('4/3')))}</Eq>
          <p>It does not depend on the planet radius. After two years with three transits, a star like the Sun shows only planets above 409 W m⁻², all of them on the hot side. After four years the limit is 162 W m⁻².</p>
          <h3>Threshold in S/N, with all parameters</h3>
          <p>The total time in transit (8) depends on <M>{row(Rst, o('/'), i('a'))}</M>. With <M>{row(Lst, o('∝'), sup(Rst, n(2)), sup(Teff, n(4)))}</M>, the flux (9) fixes this ratio without the stellar radius:</p>
          <Eq num="12a">{row(frac(Rst, i('a')), o('∝'), frac(sup(Sabs, n('1/2')), sup(Teff, n(2))), gap, t('and'), gap, Ntr, T14, o('∝'), i('T'), frac(sup(Sabs, n('1/2')), sup(Teff, n(2))), sup(row(o('('), n(1), o('−'), sup(i('b'), n(2)), o(')')), n('1/2')))}</Eq>
          <p>A colder planet, or a hotter star at the same flux, means a wider orbit and less time in front of the star. With (1) and (4b) the condition for a detection becomes</p>
          <Eq num="12b">{`<mtable displaystyle="true" columnalign="left" rowspacing="0.9em"><mtr><mtd>${row(SN, o('≈'), n('5.88'), gapS, pw(rel(Rp, sub(i('R'), o('⊕'))), '2'), gapS, under(row(pwm(rel(Rst, sub(i('R'), o('☉'))), '2'), pwm(rel(Teff, row(n(5778), unit('K'))), '1'), pwm(rel(NSR, row(n(129), unit('ppm'))), '1')), 'host star'))}</mtd></mtr><mtr><mtd>${row('<mspace width="3em"/>', o('×'), under(row(pw(rel(Sabs, row(n(280), unit('W m⁻²'))), '1/4'), sup(row(o('('), n(1), o('−'), sup(i('b'), n(2)), o(')')), n('1/4')), Db), 'orbit'), o('×'), under(pw(rel(i('T'), row(n(4), unit('yr'))), '1/2'), 'survey'), o('≥'), qmin)}</mtd></mtr></mtable>`}</Eq>
          <p>Solved for the planet radius, the smallest detectable planet is</p>
          <Eq num="12c">{`<mtable displaystyle="true" columnalign="left" rowspacing="0.9em"><mtr><mtd>${row(Rsn, o('≈'), n('1.10'), unit('R⊕'), gapS, under(row(rel(Rst, sub(i('R'), o('☉'))), pw(rel(Teff, row(n(5778), unit('K'))), '1/2'), pw(rel(NSR, row(n(129), unit('ppm'))), '1/2')), 'host star'))}</mtd></mtr><mtr><mtd>${row('<mspace width="3em"/>', o('×'), under(row(pwm(rel(Sabs, row(n(280), unit('W m⁻²'))), '1/8'), pwm(row(o('('), n(1), o('−'), sup(i('b'), n(2)), o(')')), '1/8'), pwm(Db, '1/2')), 'orbit'), o('×'), under(pwm(rel(i('T'), row(n(4), unit('yr'))), '1/4'), 'survey'), o('×'), under(pw(rel(qmin, n('7.1')), '1/2'), 'threshold'))}</mtd></mtr></mtable>`}</Eq>

          <p>Without reference values, and with the limb darkening (4a) written out, the same limit is</p>
          <Eq num="12d">{`<mtable displaystyle="true" columnalign="left" rowspacing="0.9em"><mtr><mtd>${row(Rsn, o('≈'), Rst, gapS, under(sup(brack(qmin, NSR, gapS, frac(row(n(1), o('−'), i('u'), o('/'), n(3)), row(n(1), o('−'), i('u'), paren(n(1), o('−'), sqrt(n(1), o('−'), sup(i('b'), n(2))))))), n('1/2')), 'threshold, noise, limb darkening'))}</mtd></mtr><mtr><mtd>${row('<mspace width="3em"/>', o('×'), under(sup(brack(frac(row(i('π'), o('×'), n(1), unit('h')), row(i('η'), i('T'))), gapS, frac(row(n(1), unit('au')), sub(i('R'), o('☉'))), pw(rel(Teff, row(n(5778), unit('K'))), '2'), pw(rel(row(n(238), unit('W m⁻²')), Sabs), '1/2'), frac(n(1), sqrt(n(1), o('−'), sup(i('b'), n(2))))), n('1/4')), 'total time in transit'))}</mtd></mtr></mtable>`}</Eq>
          <p>Here NSR is a plain number (129 ppm is 129 × 10⁻⁶), <M>{i('T')}</M> is in hours and <M>{row(n(1), unit('au'), o('/'), sub(i('R'), o('☉')), o('='), n(215))}</M>. For the Sun at 280 W m⁻², four years and a central transit, the first bracket contributes 0.0271 and the second 0.372. This gives <M>{row(n('0.0101'), gapS, sub(i('R'), o('☉')), o('='), n('1.10'), unit('R⊕'))}</M>, the prefactor of (12c). Equations (12b) to (12d) use the mean number of transits <M>{row(i('T'), o('/'), i('P'))}</M>, circular orbits and planets much smaller than the star. The simulation uses (7) with the values of each planet.</p>

          <h3>Threshold in transit depth, with all parameters</h3>
          <p>The depth (1) contains only the two radii, and the condition is</p>
          <Eq num="13a">{row(i('δ'), o('='), n('83.9'), unit('ppm'), gapS, pw(rel(Rp, sub(i('R'), o('⊕'))), '2'), gapS, under(pwm(rel(Rst, sub(i('R'), o('☉'))), '2'), 'host star'), o('≥'), dmin)}</Eq>
          <p>Solved for the planet radius, this is (6):</p>
          <Eq num="13b">{row(Rdepth, o('='), n('0.77'), unit('R⊕'), gapS, under(rel(Rst, sub(i('R'), o('☉'))), 'host star'), o('×'), under(pw(rel(dmin, row(n(50), unit('ppm'))), '1/2'), 'threshold'))}</Eq>
          <p>Temperature, noise, flux and observing time are missing here. The two criteria share the factor <M>{Rst}</M>, because the same planet blocks a larger fraction of a smaller star. Only the S/N threshold has an orbit term.</p>

          <h3>Transit requirement for both thresholds</h3>
          <p>Condition (11) applies in addition to either threshold. In the same form it is</p>
          <Eq num={14}>{row(Sabs, o('≥'), n(162), unit('W m⁻²'), gapS, pw(rel(Rst, sub(i('R'), o('☉'))), '2'), pw(rel(Teff, row(n(5778), unit('K'))), '4'), pwm(rel(Mst, sub(i('M'), o('☉'))), '2/3'), pw(rel(Nmin, n(3)), '4/3'), pwm(rel(i('T'), row(n(4), unit('yr'))), '4/3'))}</Eq>
          <p>It contains no planet radius, so it does not favour any size. It decides which stars can show cold planets at all, and large hot stars drop out first. The figure shows the three conditions for three stars. Planets below a line are lost.</p>
        </div>
        <LimitPlot cuts={cuts} rsun={pop.meta.rsun_in_rearth} />
        <div className="prose">
          <p>The solid lines rise towards the cold side (orbit). At the same flux the lines of larger stars lie higher (host star), and they end at a higher flux (transit requirement). The table gives the exponent of each parameter and the factor by which it changes the typical S/N limit from the hot to the cold side. A factor above 1 removes more small planets on the cold side, a factor below 1 removes more on the hot side.</p>
        </div>
        <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>Cold-to-hot factors are geometric means over the stars and orbits between 10 and 2000 W m⁻² with at least {cuts.nMin} transits in {cuts.years} yr. The observing time and the thresholds are equal on both sides and cancel.</caption>
            <thead><tr><th>Parameter</th><th>Depth limit</th><th>S/N limit</th><th>Lowest flux (14)</th><th>Factor P4</th><th>Factor P5</th><th>Factor all</th></tr></thead>
            <tbody>
              {([
                ['Stellar radius', 'R★', 'R★', 'R★²', (f: LimitFactors) => f.rStar],
                ['Stellar temperature', '', 'T_eff^1/2', 'T_eff^4', (f: LimitFactors) => f.teff],
                ['Stellar noise', '', 'NSR^1/2', '', (f: LimitFactors) => f.nsr],
                ['Absorbed flux', '', 'S^−1/8', '', (f: LimitFactors) => f.flux],
                ['Stellar mass', '', '', 'M★^−2/3', null],
                ['Observing time', '', 'T^−1/4', 'T^−4/3', null],
                ['Threshold', 'δ_min^1/2', '(S/N)_min^1/2', 'N_min^4/3', null],
                ['Product', '', '', '', (f: LimitFactors) => f.product],
                ['Full S/N limit (7)', '', '', '', (f: LimitFactors) => f.full],
              ] as [string, string, string, string, ((f: LimitFactors) => number) | null][]).map(([name, d, q, low, f]) => (
                <tr key={name} className={name === 'Product' ? 'first' : ''}>
                  <td>{name}</td>{[d, q, low].map((c, k) => <td key={k}><Pow s={c} /></td>)}
                  {factors.map((v, k) => <td key={`f${k}`}>{f ? fmt(f(v)) : ''}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prose bias-after">
          <p>In P4 the hot and cold planets have the same kind of host. Only the flux factor of 1.33 remains, and the cold side loses more small planets. In P5 after four years the cold hosts are smaller (0.64), slightly cooler (0.95) and slightly less noisy (0.98). Together these factors outweigh the flux factor of 1.25. For the depth cut only the first row counts: 1.00 in P4, where nothing changes, and 0.64 in P5, where the hot side has the higher limit.</p>
        </div>
        <div className="table-scroll">
          <table className="prov bias-table">
            <caption>Radius limits for three example stars with the settings chosen above ({cuts.years} yr, S/N ≥ {cuts.snr}, δ ≥ {cuts.ppm} ppm). Circular orbit, central transit, mean number of transits T/P.</caption>
            <thead><tr><th>Star</th><th>S<sub>abs</sub> [W m⁻²]</th><th>Period</th><th>Transits</th><th>T<sub>14</sub></th><th>Limit from S/N</th><th>Limit from depth</th></tr></thead>
            <tbody>
              {HOSTS.flatMap((h) => [2000, 280, 100].map((S, k) => {
                const l = limitsAt(h, S, cuts, pop.meta);
                return (
                  <tr key={h.name + S} className={k === 0 ? 'first' : ''}>
                    <td>{k === 0 ? <>{h.name}<small>{h.note}, {h.R} R☉</small></> : ''}</td>
                    <td>{S}</td><td>{l.P < 100 ? l.P.toFixed(1) : l.P.toFixed(0)} d</td><td>{l.n.toFixed(l.n < 10 ? 1 : 0)}</td><td>{l.T14.toFixed(1)} h</td>
                    <td>{l.rSnr === null || !Number.isFinite(l.rSnr) ? 'too few transits' : `${l.rSnr.toFixed(2)} R⊕`}</td><td>{l.rDepth.toFixed(2)} R⊕</td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section bias-text" aria-labelledby="bias-who">
        <h2 id="bias-who">Which planets are lost, and what happens to the mean</h2>
        <div className="prose">
          <h3>The population</h3>
          <p>Radii and periods of the simulated planets follow the occurrence rates of <a href="https://doi.org/10.3847/1538-3881/ac8fea" target="_blank" rel="noopener">Bergsten et al. (2022)</a>, derived from Kepler planets. The radius test uses planets of 0.5 to 5 M⊕, which have radii between <M>{row(Ra, o('='), n(0.87))}</M> and <M>{row(Rb, o('='), n(1.66), unit('R⊕'))}</M>. These planets lie below the radius valley, where the Bergsten et al. rates are proportional to <M>{row(n(1), o('/'), i('R'))}</M> for every period and stellar mass. Their radius distribution is therefore the same for every star and orbit, and so also for hot and cold planets:</p>
          <Eq num={15}>{row(fR, o('='), frac(n(1), row(i('R'), t('ln'), o('&#8289;'), o('('), Rb, o('/'), Ra, o(')'))), gap, t('for'), gap, Ra, o('≤'), i('R'), o('≤'), Rb)}</Eq>
          <p>The radii are not uniformly distributed. Small planets are more common, and the density at 0.87 R⊕ is 1.9 times that at 1.66 R⊕. Only in <M>{row(t('log'), o('&#8289;'), '<mspace width="0.15em"/>', i('R'))}</M> is the distribution uniform. The selection bias does not need a particular shape of <M>{fR}</M>. It is enough that the shape is the same on both sides, which gives the same mean radius in the population:</p>
          <Eq num={16}>{row(avg('hot'), o('='), avg('cold'), o('='), row(o('∫'), i('R'), fR, dR), o('='), frac(row(Rb, o('−'), Ra), row(t('ln'), o('&#8289;'), o('('), Rb, o('/'), Ra, o(')'))), o('='), n('1.22'), unit('R⊕'), o('≡'), i('μ'))}</Eq>
          <p>The simulated planets agree with this. All transiting planets of 0.5 to 5 M⊕ in the test window have a mean radius of 1.223 ± 0.001 R⊕ on the hot side and 1.224 ± 0.002 R⊕ on the cold side (P1, P4 and P5, 100 realisations). Grazing transits are excluded. The figure shows five of the realisations. Plotted against the absorbed flux, they show no step at the threshold. The right panel shows the planets of this population that the survey detects. The value in brackets is the bias calculated below; the rest of the difference is statistical scatter.</p>
        </div>
        <FluxStep pop={pop} cuts={cuts} />
        <div className="prose bias-after">

          <h3>Detected by the survey</h3>
          <p>The survey keeps a planet if its radius exceeds the limit of its star and orbit. The completeness <M>{CR}</M> is the fraction of stars and orbits on one side whose limit lies below <M>{i('R')}</M>. The detected planets then follow <M>{row(fR, CR)}</M>, with the mean</p>
          <Eq num={17}>{row(avg('det'), o('='), frac(row(o('∫'), i('R'), fR, CR, dR), row(o('∫'), fR, CR, dR)))}</Eq>
          <p>The transit requirement (2) does not depend on the radius. It multiplies <M>{i('C')}</M> by a constant that cancels in (17), and affects the mean only through the choice of stars that remain on each side. Subtracting the original mean <M>{i('μ')}</M> gives the shift caused by the survey:</p>
          <Eq num={18}>{row(avg('det'), o('−'), i('μ'), o('='), frac(row(o('∫'), o('('), i('R'), o('−'), i('μ'), o(')'), fR, CR, dR), row(o('∫'), fR, CR, dR)), o('='), frac(row(t('Cov'), o('('), i('R'), o(','), i('C'), o(')')), row(o('⟨'), i('C'), o('⟩'))))}</Eq>
          <p>Covariance and mean are taken over <M>{fR}</M>. Large planets are easier to detect, so <M>{i('C')}</M> never decreases with <M>{i('R')}</M>, the covariance cannot be negative, and the survey can only raise the mean. Each side has its own completeness, and <M>{i('μ')}</M> cancels in the difference:</p>
          <Eq num={19}>{row(t('Δ'), i('R'), o('='), under(frac(cov('hot'), row(o('⟨'), sub(i('C'), t('hot')), o('⟩'))), 'shift of the hot mean'), o('−'), under(frac(cov('cold'), row(o('⟨'), sub(i('C'), t('cold')), o('⟩'))), 'shift of the cold mean'))}</Eq>
          <p>This is the selection bias. Since <M>{fR}</M> is the same on both sides, only the difference between the two completeness curves can produce it. Equal radii before the survey give equal radii after it if the two completeness curves are proportional to each other. Otherwise the two means generally shift by different amounts.</p>
        </div>
        <BeforeAfter pop={tracers} cuts={cuts} />
        <div className="prose bias-after">
          <p>After four years with S/N ≥ 7.1 the distribution looks almost flat. The small planets are still more common in the population, but <M>{CR}</M> rises roughly as fast as <M>{fR}</M> falls, so the survey detects a smaller fraction of them.</p>
          <h3>Which side shifts more</h3>
          <p>If all stars and orbits of one side had the same limit <M>{Rm}</M> between <M>{Ra}</M> and <M>{Rb}</M>, the completeness would jump from 0 to 1 at this radius, and (15) and (17) would give</p>
          <Eq num={20}>{row(avg('det'), o('='), frac(row(Rb, o('−'), Rm), row(t('ln'), o('&#8289;'), o('('), Rb, o('/'), Rm, o(')'))))}</Eq>
          <p>This grows with the limit: 1.22 R⊕ for a limit of 0.87 R⊕, 1.30 R⊕ for 1.0 R⊕ and 1.47 R⊕ for 1.3 R⊕. The side with the higher limit ends up with the larger mean. In the population the limits are spread over a range of radii, so the completeness curves in the figure rise gradually. Stars and orbits with a limit above <M>{Rb}</M> lose all their planets and no longer contribute to the mean.</p>
          <p>Dividing the limit of a cold planet by that of a hot planet removes the observing time and the threshold:</p>
          <Eq num={21}>{row(frac(subsup(i('R'), row(t('min'), o(','), t('cold')), t('S/N')), subsup(i('R'), row(t('min'), o(','), t('hot')), t('S/N'))), o('≈'), under(frac(sub(row(o('('), sup(Rst, n('3/4')), sup(Lst, n('1/8')), sup(NSR, n('1/2')), o(')')), t('cold')), sub(row(o('('), sup(Rst, n('3/4')), sup(Lst, n('1/8')), sup(NSR, n('1/2')), o(')')), t('hot'))), 'host star'), o('×'), under(sup(paren(frac(sub(i('S'), t('hot')), sub(i('S'), t('cold')))), n('1/8')), 'orbit'))}</Eq>
          <p>A ratio above 1 raises the limit of the cold side and favours large cold planets. A ratio below 1 favours large hot planets. The orbit factor is always above 1 because <M>{row(sub(i('S'), t('hot')), o('>'), sub(i('S'), t('cold')))}</M>. The host factor falls below 1 when the cold planets orbit smaller stars. For the depth cut, (6) leaves only the stellar radii:</p>
          <Eq num={22}>{row(frac(subsup(i('R'), row(t('min'), o(','), t('cold')), i('δ')), subsup(i('R'), row(t('min'), o(','), t('hot')), i('δ'))), o('='), frac(sub(i('R'), row(o('★'), o(','), t('cold'))), sub(i('R'), row(o('★'), o(','), t('hot')))))}</Eq>
        </div>
        <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>Cold-to-hot ratio of the radius limits for planets with at least three transits between 10 and 2000 W m⁻². Geometric means over {tracers.pooled ?? tracers.meta.realisations} realisations. The product follows (21), the next column uses the full limit (7).</caption>
            <thead><tr><th>Sample</th><th>Time</th><th>Host factor</th><th>Orbit factor</th><th>Product</th><th>S/N limit (7)</th><th>Depth limit (22)</th></tr></thead>
            <tbody>
              {ratios.map(({ s, y, r }) => (
                <tr key={s + y} className={y === 4 ? 'first' : ''}><td><b>{y === 4 ? s : ''}</b></td><td>{y} yr</td><td>{fmt(r.host)}</td><td>{fmt(r.orbit)}</td><td>{fmt(r.host * r.orbit)}</td><td>{fmt(r.limit)}</td><td>{fmt(r.depth)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prose bias-after">
          <h3>The orbit favours large cold planets</h3>
          <p>Around a given star, cold planets have longer periods and spend less total time in transit, so their radius limit is higher. More small planets are lost on the cold side and the cold mean rises more. P4 shows this case, because its hot and cold planets orbit M dwarfs of the same size: the host factor is 0.99 after four years, the orbit factor 1.33, and (19) gives ΔR = −0.03 R⊕. The depth cut has no orbit term. At 50 ppm its limit for these stars is about 0.4 R⊕, below the smallest planet of the test, and ΔR stays at zero.</p>
          <h3>The host star favours large hot planets</h3>
          <p>In P5 the two sides have different hosts. According to (11), a short survey finds cold planets only around stars of low luminosity, which are small. After four years the median host radius in P5 is 0.83 R☉ on the cold side and 1.38 R☉ on the hot side. The depth cut then removes more small planets on the hot side and gives ΔR = +0.07 R⊕, the same sign as the real effect of steam atmospheres.</p>
          <p>For the S/N cut the host factor of 0.60 outweighs the orbit factor of 1.25, but ΔR is only +0.01 R⊕. The limit exceeds <M>{Rb}</M> for 40 % of the hot stars and orbits and for 9 % of the cold ones. They drop out completely, and the limits of those that remain are similar on both sides.</p>
          <p>With longer observation, cold planets around larger stars reach three transits as well. After 16.5 years the host radii are nearly equal (1.40 and 1.46 R☉), the host factor rises to 0.95, and the orbit term makes ΔR slightly negative for the S/N cut.</p>
        </div>
        <div className="bias-tables">
          <div className="table-scroll">
            <table className="prov bias-table">
              <caption>Planets between {winText.replace(' to ', ' and ')} with the settings chosen above ({realisations > 1 ? `${realisations} realisations pooled` : 'this realisation'}). Radius limits are medians over the planets with enough transits, from (6) and (7).</caption>
              <thead><tr><th /><th className="hot">Hot</th><th className="cold">Cold</th></tr></thead>
              <tbody>{rows.map(([k, f]) => <tr key={k}><td>{k}</td><td>{f(hot)}</td><td>{f(cold)}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-scroll">
            <table className="prov bias-table">
              <caption>ΔR = ⟨R⟩<sub>hot</sub> − ⟨R⟩<sub>cold</sub> in R⊕ for the detected planets, calculated from (19) for 0.5 to 5 M⊕ and at least three transits. In the population ΔR = 0.</caption>
              <thead><tr><th>Sample and criterion</th>{years.map((y) => <th key={y}>{y} yr</th>)}</tr></thead>
              <tbody>
                {table.flatMap(({ s, rows: rr }) => rr.map((r, k) => (
                  <tr key={s + r.name} className={k === 0 ? 'first' : ''}><td><b>{k === 0 ? (s === 'all' ? 'P1 + P4 + P5' : s) : ''}</b> {r.name}</td>{r.v.map((d, j) => <td key={j}>{Math.abs(d) < 5e-4 ? '0' : sgn(d, 3)}</td>)}</tr>
                )))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="prose">
          <h3>Mean radius at each flux</h3>
          <p>The two means above average over a wide range of fluxes. The same equations also give the mean at a single flux (button "30 bins in S" in the plot at the top). Consider all stars and orbits <M>{i('j')}</M> near the flux <M>{i('S')}</M> that show enough transits. Each has a radius limit from (6) or (7), and only radii between <M>{Ra}</M> and <M>{Rb}</M> occur:</p>
          <Eq num={23}>{row(sub(row(o('⟨'), i('R'), o('⟩')), t('det')), atS, o('='), frac(row(sub(o('∑'), i('j')), o('('), Rb, o('−'), xj, o(')')), row(sub(o('∑'), i('j')), t('ln'), o('&#8289;'), o('('), Rb, o('/'), xj, o(')'))), gap, xj, o('='), t('min'), o('&#8289;'), o('('), t('max'), o('&#8289;'), o('('), sub(i('R'), row(t('min'), o(','), i('j'))), o(','), Ra, o(')'), o(','), Rb, o(')'))}</Eq>
          <p>This is (17) with the distribution (15) inserted. A star and orbit with a low limit, <M>{row(xj, o('='), Ra)}</M>, contributes all its planets and leaves the mean at 1.22 R⊕. With a limit between <M>{Ra}</M> and <M>{Rb}</M> its small planets are missing and the mean rises. With <M>{row(xj, o('='), Rb)}</M> it contributes nothing. No term can lower the mean, so the detected planets lie above the population at every flux.</p>
          <p>How the limit changes with flux follows from (10). With the host term <M>{row(i('H'), o('='), sup(Rst, n('3/4')), sup(Lst, n('1/8')), sup(NSR, n('1/2')))}</M>,</p>
          <Eq num={24}>{row(frac(row(dln, Rsn), row(dln, i('S'))), o('='), under(row(o('−'), frac(n(1), n(8))), 'orbit'), o('+'), under(frac(row(dln, i('H')), row(dln, i('S'))), 'host star'), gap, frac(row(dln, Rdepth), row(dln, i('S'))), o('='), under(frac(row(dln, Rst), row(dln, i('S'))), 'host star'))}</Eq>
          <p>Around one star the S/N limit rises by 33 % when the flux drops by a factor of ten. The stars change with flux as well, and this works in the opposite direction: the highest fluxes are reached mainly around large, luminous stars, so <M>{i('H')}</M> grows with <M>{i('S')}</M>.</p>
          <p>For S/N ≥ 7.1 and four years, the orbit wins down to about 700 W m⁻². The typical limit rises and the mean increases slowly from 1.27 to 1.29 R⊕. Below that, the transit requirement (11) removes the large stars, <M>{i('H')}</M> falls faster and compensates the orbit. The mean stays between 1.28 and 1.30 R⊕ on both sides of 280 W m⁻², without a step.</p>
          <p>For the depth cut only the stellar radius counts. Its median falls from 1.7 R☉ above 100k W m⁻² to 0.5 R☉ below 100 W m⁻², and the mean radius follows from 1.34 R⊕ down to the population value of 1.22 R⊕. Most of the last decrease comes from the transit requirement, which removes the large stars within a narrow flux range. After four years this range is about 200 to 800 W m⁻² and includes the threshold, so the curve drops from 1.28 to 1.22 R⊕ there and resembles the step expected from steam atmospheres.</p>
          <p>The two can be told apart by the observing time. According to (11) the flux of the drop scales as <M>{sup(i('T'), row(o('−'), n('4/3')))}</M>. It lies near 1000 W m⁻² after two years, near 400 W m⁻² after four and near 150 W m⁻² after 8.5 years. The runaway greenhouse threshold does not move.</p>
          <p>The selection bias is therefore a trend with flux that is not tied to the threshold. The radius test turns it into a difference, because it compares the averages of this curve over the two sides:</p>
          <Eq num={25}>{row(t('Δ'), i('R'), o('='), frac(row(sub(o('∫'), t('hot')), sub(row(o('⟨'), i('R'), o('⟩')), t('det')), atS, sub(i('n'), t('det')), atS, t('d'), i('S')), row(sub(o('∫'), t('hot')), sub(i('n'), t('det')), atS, t('d'), i('S'))), o('−'), frac(row(sub(o('∫'), t('cold')), sub(row(o('⟨'), i('R'), o('⟩')), t('det')), atS, sub(i('n'), t('det')), atS, t('d'), i('S')), row(sub(o('∫'), t('cold')), sub(i('n'), t('det')), atS, t('d'), i('S'))))}</Eq>
          <p>Here <M>{row(sub(i('n'), t('det')), atS)}</M> is the number of detected planets per unit flux. ΔR depends on the chosen flux limits for this reason. With 0 to 1M W m⁻² the hot side includes many very hot planets with low limits, its mean falls, and ΔR changes from −0.005 to −0.018 R⊕ for the S/N cut. Steam atmospheres would instead raise the radii only above the threshold.</p>
        </div>
        <div className="table-scroll">
          <table className="prov bias-table bias-ratio">
            <caption>Radius limit and calculated mean radius for P1 + P4 + P5 with the settings chosen above ({cutsText}). Host factor <i>H</i> and orbit factor <i>S</i><sup>−1/8</sup> are relative to the first row and refer to the S/N cut.</caption>
            <thead><tr><th>S<sub>abs</sub> [W m⁻²]</th><th>Enough transits</th><th>Median R★</th><th>Host factor</th><th>Orbit factor</th><th>Median limit</th><th>⟨R⟩ detected</th></tr></thead>
            <tbody>
              {trend.map((b) => (
                <tr key={b.hi}><td>{fmtS(b.hi)} to {fmtS(b.lo)}</td><td>{share(b.share, 1)}</td><td>{fmt(b.rStar)} R☉</td><td>{fmt(b.host / trend[0].host)}</td><td>{fmt(b.orbit / trend[0].orbit)}</td><td>{Number.isFinite(b.limit) ? `${fmt(b.limit)} R⊕` : 'none'}</td><td>{fmt(b.mean, 3)} R⊕</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prose bias-after">
          <h3>Planets above 5 M⊕</h3>
          <p>The plot at the top can also show the planets above the radius valley, up to 3.5 R⊕. Their share depends on the period and the stellar mass, so with them the radii already differ before the survey: 2.03 ± 0.01 R⊕ on the hot side and 2.09 ± 0.02 R⊕ on the cold side. A ΔR measured without the mass filter contains this difference in addition to the selection bias.</p>
          <h3>Simplifications</h3>
          <p>The population contains the transiting planets that Bioverse places around the P1, P4 and P5 stars in LOPS2, with periods from 2 to 2500 days; beyond 500 days the occurrence rates are extrapolated. The noise is constant in time and starts at its level at the beginning of the mission. Stellar variability and radius measurement errors are not included. The calculated values use the stars and orbits of 100 realisations. For the M dwarfs below 0.56 M☉ the radius valley lies at 1.63 R⊕, slightly below the upper limit of the test; this is neglected in (15). A single realisation has only about 20 detected cold planets of 0.5 to 5 M⊕ after four years, and its ΔR scatters by about 0.05 R⊕, more than the calculated bias of the S/N cut.</p>
        </div>
      </section>
    </>
  );
});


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
const dln = `${t('d')}<mspace width="0.12em"/>${t('ln')}<mspace width="0.12em"/>`;
const xj = sub(i('x'), i('j'));
const Ra = sub(i('R'), i('a'));
const Rb = sub(i('R'), i('b'));
const fR = row(i('f'), o('('), i('R'), o(')'));
const CR = row(i('C'), o('('), i('R'), o(')'));
const dR = row('<mspace width="0.15em"/>', t('d'), i('R'));
const Rm = sub(i('R'), t('min'));
const avg = (s: string) => sub(row(o('⟨'), i('R'), o('⟩')), t(s));
const cov = (s: string) => row(t('Cov'), o('('), i('R'), o(','), sub(i('C'), t(s)), o(')'));
const under = (body: string, label: string) => `<munder><munder accentunder="true">${row(body)}<mo stretchy="true">⏟</mo></munder><mtext>${label}</mtext></munder>`;
const Q12 = `<msubsup>${row(o('('), SN, o(')'))}${t('min')}${n('1/2')}</msubsup>`;
