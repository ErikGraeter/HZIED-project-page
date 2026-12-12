// Section 06: Bayesian fit of the step position.  The threshold is a free
// parameter here; the plot is the hero's renderer with the posterior layer on.

import { useEffect, useRef, useState } from 'react';
import type { ModelState } from '../../model/compute';
import { verdict } from '../../model/evidence';
import { COLORS, PlotView } from '../../plot/PlotView';
import type { SceneState } from '../../timeline/storyboard';
import { signed } from '../format';

const sceneFor = (n: number): SceneState => ({
  t: 0, phase: 'hold', rigs: [], focusPlanet: -1, focusShot: null, ghost: null,
  threshold: 1, thresholdAlpha: 1, bins: 0, step: 0, test: 0, models: 1, select: 1,
  seqN: n, dimOthers: 1, evidence: 0, overlays: 1,
});

export function ThresholdSection({ model }: { model: ModelState }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [step, setStep] = useState(Infinity);   // index on the survey-size grid, Infinity = all planets
  const { seq, params, planets } = model;
  const last = seq.length - 1;
  const k = Math.min(step, last);
  const fit = seq[k];

  useEffect(() => {
    const plot = new PlotView(canvasRef.current!);
    plot.setData({ planets, S_thresh: params.S_thresh, seq, final: model.final, bins: model.bins });
    let live = true;
    const draw = () => {
      if (!live || !wrapRef.current) return;
      const r = wrapRef.current.getBoundingClientRect();
      plot.resize(r.width, r.height, window.devicePixelRatio || 1);
      plot.draw({ scene: sceneFor(fit.n), sb: null, hover: -1, selected: -1 });
    };
    const ro = new ResizeObserver(draw);
    ro.observe(wrapRef.current!);
    document.fonts?.ready.then(draw);
    return () => { live = false; ro.disconnect(); };
  }, [model, fit]); // eslint-disable-line react-hooks/exhaustive-deps

  const [q16, q50, q84] = fit.sQ.map(Math.round);
  return (
    <section className="section" aria-labelledby="threshold">
      <div className="section-head">
        <div className="section-num">06 Threshold fit</div>
        <div>
          <h2 id="threshold">Where does the step lie?</h2>
          <p className="lede">The t-test needs the threshold as an input. A Bayesian fit of a step model leaves its position free and infers it from the planets.</p>
        </div>
      </div>

      <div className="dur-controls err-controls">
        <label className="err-ctl dur-year">
          <span className="ctl-k">Observed planets: <strong>N = {fit.n}</strong></span>
          <input type="range" min={0} max={last} step={1} value={k} onChange={(e) => setStep(+e.target.value)}
            aria-label="Number of observed planets" aria-valuetext={`${fit.n} planets`} />
        </label>
      </div>

      <figure className="figure card">
        <h4>Bayesian fit of the threshold position <span className="err-meta">({model.sample.meta.label}, toy model)</span></h4>
        <div className="chart-legend">
          <span><i className="lg-dot" style={{ background: COLORS.hot }} />hot, with steam</span>
          <span><i className="lg-ring" />hot, no steam</span>
          <span><i className="lg-dot" style={{ background: COLORS.cold }} />cold</span>
          <span><i className="lg-dash" />H0, one mean radius</span>
          <span><i className="lg-line" style={{ borderColor: COLORS.draw, borderTopWidth: 1 }} />{fit.draws.length} posterior draws of H1</span>
          <span><i className="lg-line" style={{ borderColor: COLORS.best, borderTopWidth: 3 }} />best fit</span>
        </div>
        <div className="thr-plot" ref={wrapRef}>
          <canvas ref={canvasRef} role="img"
            aria-label={`Planet radius versus absorbed flux with the fitted step: threshold ${q50} W per square metre, 68 percent interval ${q16} to ${q84}.`} />
        </div>
        <figcaption>
          H1 is a step in mean radius at a free threshold with S_thresh ~ U(10, 1000) W m⁻², and H0 is one mean radius. The white dashed line marks the injected threshold, the red ticks at the top show the thresholds of the posterior draws. Planets not yet observed are dimmed. This toy model is computed live and is not the thesis inference, which fits the Schlecker et al. (2024) step model with nested sampling.
        </figcaption>
      </figure>

      <div className="stat-row">
        <div className="stat"><div className="k">Fitted S_thresh (posterior median)</div><div className="v">{q50}<small>W m⁻² (injected {Math.round(params.S_thresh)})</small></div></div>
        <div className="stat"><div className="k">68 % interval</div><div className="v">{q16}–{q84}<small>W m⁻²</small></div></div>
        <div className="stat"><div className="k">ln ΔZ, H1 against H0</div><div className="v">{signed(fit.lnK, 1)}<small>{verdict(fit.lnK).label}</small></div></div>
      </div>
    </section>
  );
}
