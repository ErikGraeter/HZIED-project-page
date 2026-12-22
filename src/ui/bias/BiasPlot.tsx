// Radius versus absorbed flux of the null population, with the mean radii of the
// detected hot and cold planets.  Drag with the mouse to zoom, double-click to reset.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear, scaleLog } from 'd3-scale';
import { fluxBins, fluxTrend, type BiasSample, type Cuts, type Planet, type Population, type Summary } from '../../model/selection';

const C = {
  hot: '#B2182B', cold: '#2166AC', hotRGB: '178,24,43', coldRGB: '33,102,172',
  ink: '#111', ink2: '#333', muted: '#555', grid: 'rgba(0,0,0,0.08)',
};
const FONT = '"LM Roman", "LM Math", "Times New Roman", serif';
const MONO = '"LM Roman", "LM Math", "Times New Roman", serif';

interface View { x: [number, number]; y: [number, number] }
/** Planets and means shown: all transiting planets, the detected ones, or both. */
export type Stage = 'before' | 'after' | 'both';
interface Props { pop: Population; planets: Planet[]; summary: Summary; cuts: Cuts; stage: Stage; windowOnly: boolean; rockyOnly: boolean; binned: boolean;
  /** Stars and orbits for the calculated curve. */
  tracers: Population; samples: Record<BiasSample, boolean> }

export function BiasPlot(props: Props) {
  const { pop, planets, summary, cuts, stage, windowOnly, rockyOnly, binned, tracers, samples } = props;
  const bins = useMemo(() => (binned ? fluxBins(pop, planets) : []), [pop, planets, binned]);
  const trend = useMemo(() => (bins.length && rockyOnly ? fluxTrend(tracers, samples, cuts, [...bins.map((b) => b.hi), bins[bins.length - 1].lo * (1 - 1e-9)]) : []), [bins, rockyOnly, tracers, samples, cuts]);
  const showLost = stage !== 'after', overlay = stage === 'both';
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // the canvas needs the web font before it can draw with it
  const [, setFontReady] = useState(false);
  useEffect(() => { void Promise.all(['12px "LM Roman"', '600 12px "LM Roman"', 'italic 12px "LM Roman"', '12px "LM Math"'].map((f) => document.fonts.load(f, 'R⊕⟨'))).then(() => setFontReady(true)); }, []);
  const [zoom, setZoom] = useState<View | null>(null);
  const [hover, setHover] = useState<{ q: Planet; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  useLayoutEffect(() => {
    const c = ref.current!;
    // measure at once: the observer's first call waits for a rendered frame
    const measure = () => setSize((p) => (p.w === c.clientWidth && p.h === c.clientHeight ? p : { w: c.clientWidth, h: c.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setZoom(null), [windowOnly, rockyOnly, pop.meta.window[0], pop.meta.window[1]]);
  useEffect(() => setHover(null), [planets, stage, zoom]);

  const { w, h } = size;
  const small = w < 520;
  const m = { l: small ? 42 : 54, r: 12, t: 14, b: 46 };
  const view: View = zoom ?? { x: windowOnly ? [pop.meta.window[1] * 1.3, pop.meta.window[0] / 1.25] : [Math.max(1.6e6, pop.meta.window[1] * 1.1), Math.min(2, pop.meta.window[0] / 1.1)], y: rockyOnly ? [0.82, 1.72] : [0.6, 3.7] };
  const x = scaleLog().domain(view.x).range([m.l, Math.max(w - m.r, m.l + 1)]);
  const y = scaleLinear().domain(view.y).range([Math.max(h - m.b, m.t + 1), m.t]);

  // The points are drawn once per selection and view into their own layer, so that
  // hovering and dragging stay fast with the pooled realisations (3e5 points).
  const toX = (S: number) => m.l + (Math.log(view.x[0] / S) / Math.log(view.x[0] / view.x[1])) * (w - m.r - m.l);
  const toY = (R: number) => h - m.b - ((R - view.y[0]) / (view.y[1] - view.y[0])) * (h - m.b - m.t);
  const cache = useRef<{ key: unknown[]; canvas: HTMLCanvasElement } | null>(null);
  const layer = () => {
    const key = [planets, stage, w, h, view.x[0], view.x[1], view.y[0], view.y[1]];
    if (cache.current && key.every((k, j) => k === cache.current!.key[j])) return cache.current.canvas;
    const canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d')!;
    g.scale(dpr, dpr);
    const dots = (det: boolean, r: number, fill: string) => {
      g.fillStyle = fill;
      for (const q of planets) {
        if (q.detected !== det) continue;
        const X = toX(pop.S[q.i]), Y = toY(pop.R[q.i]);
        if (X < m.l || X > w - m.r || Y < m.t || Y > h - m.b) continue;
        if (pop.pooled) g.fillRect(X - r, Y - r, 2 * r, 2 * r);
        else { g.beginPath(); g.arc(X, Y, r, 0, 6.2832); g.fill(); }
      }
    };
    const many = !!pop.pooled, big = small ? 1.5 : 1.9;
    if (overlay) dots(false, many ? 0.5 : 1.3, many ? 'rgba(214,140,30,0.3)' : 'rgba(214,140,30,0.55)');
    else if (showLost) dots(false, many ? 0.5 : big, many ? 'rgba(60,60,60,0.25)' : 'rgba(60,60,60,0.5)');
    dots(true, many ? 0.5 : big, many ? 'rgba(60,60,60,0.25)' : 'rgba(60,60,60,0.5)');
    cache.current = { key, canvas };
    return canvas;
  };

  useEffect(() => {
    const c = ref.current!;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // resizing clears the buffer, so do it only when the size has changed
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const x0 = m.l, x1 = w - m.r, y0 = h - m.b, y1 = m.t;

    // axes
    g.font = `12px ${MONO}`; g.lineWidth = 1;
    const decades = Math.abs(Math.log10(view.x[0] / view.x[1]));
    const mant = decades > 3 ? [1] : decades > 1.2 ? [1, 2, 5] : [1, 1.5, 2, 3, 4, 5, 6, 8];
    g.textAlign = 'center'; g.textBaseline = 'top';
    let lastX = -1e9;
    for (let d = 6; d >= -1; d--) for (const k of [...mant].reverse()) {
      const v = k * 10 ** d;
      if (v > view.x[0] || v < view.x[1]) continue;
      const X = x(v);
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(X, y1); g.lineTo(X, y0); g.stroke();
      if (X - lastX < 38) continue;
      lastX = X;
      g.fillStyle = C.muted; g.fillText(v >= 1e6 ? `${v / 1e6}M` : v >= 1e4 ? `${v / 1e3}k` : String(v), X, y0 + 7);
    }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const v of y.ticks(6)) {
      const Y = y(v);
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, Y); g.lineTo(x1, Y); g.stroke();
      g.fillStyle = C.muted; g.fillText(y.tickFormat(6)(v), x0 - 7, Y);
    }
    g.fillStyle = C.ink2; g.font = `13px ${FONT}`; g.textAlign = 'center';
    g.fillText(small ? '← hotter    S [W/m²]    colder →' : '← hotter    absorbed flux S [W/m²]    colder →', (x0 + x1) / 2, h - 12);
    g.save(); g.translate(11, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.fillText('planet radius R [R⊕]', 0, 0); g.restore();

    g.save();
    g.beginPath(); g.rect(x0, y1, x1 - x0, y0 - y1); g.clip();
    g.drawImage(layer(), 0, 0, w, h);

    // threshold and means
    const { s_thresh: st, window: [s0, s1] } = pop.meta;
    g.strokeStyle = '#111'; g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(x(st), y1); g.lineTo(x(st), y0); g.stroke(); g.setLineDash([]);
    const tag = (s: string, X: number, Y: number, col: string, align: CanvasTextAlign, light = false) => {
      g.font = light ? `13px ${FONT}` : `600 13.5px ${FONT}`; g.textAlign = align; g.textBaseline = 'bottom';
      const tw = g.measureText(s).width, L = align === 'right' ? X - tw : X;
      g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(L - 4, Y - 16, tw + 8, 18);
      g.fillStyle = col; g.fillText(s, X, Y);
    };
    for (const b of bins) {
      const hot = b.lo >= st - 1e-6, xa = x(b.hi), xb = x(b.lo), xm = (xa + xb) / 2;
      const mark = (v: typeof b.population, col: string, dash: boolean, dx: number) => {
        if (!v.n) return;
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = dash ? 3 : 4.5;
        g.beginPath(); g.moveTo(xa, y(v.mean)); g.lineTo(xb, y(v.mean)); g.stroke();
        g.strokeStyle = col; g.lineWidth = dash ? 1.5 : 2.5; if (dash) g.setLineDash([4, 3]);
        g.beginPath(); g.moveTo(xa, y(v.mean)); g.lineTo(xb, y(v.mean)); g.stroke(); g.setLineDash([]);
        if (Number.isFinite(v.se)) { g.lineWidth = 1.2; g.beginPath(); g.moveTo(xm + dx, y(v.mean - v.se)); g.lineTo(xm + dx, y(v.mean + v.se)); g.stroke(); }
        g.lineWidth = 1;
      };
      if (showLost) mark(b.population, hot ? C.hot : C.cold, true, overlay ? -1 : 0);
      if (stage !== 'before') mark(b.detected, hot ? C.hot : C.cold, false, overlay ? 1 : 0);
    }
    if (stage !== 'before' && trend.length) {
      const path = () => {
        g.beginPath();
        let open = false;
        for (const b of trend) {
          if (b.n < 5 || !Number.isFinite(b.mean)) { open = false; continue; }
          const X = x(Math.sqrt(b.hi * b.lo)), Y = y(b.mean);
          if (open) g.lineTo(X, Y); else g.moveTo(X, Y);
          open = true;
        }
        g.stroke();
      };
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4; path();
      g.strokeStyle = '#111'; g.lineWidth = 1.8; path(); g.lineWidth = 1;
    }
    if (!binned) for (const [o, a, b, col, rgb, hot] of [[summary.hot, s1, st, C.hot, C.hotRGB, true], [summary.cold, st, s0, C.cold, C.coldRGB, false]] as const) {
      if (showLost && Number.isFinite(o.before.se)) {
        const Y = y(o.before.mean), light = hot ? C.hot : C.cold;
        if (!overlay) { g.fillStyle = `rgba(${rgb},0.22)`; g.fillRect(x(a), y(o.before.mean + o.before.se), x(b) - x(a), y(o.before.mean - o.before.se) - y(o.before.mean + o.before.se)); }
        g.strokeStyle = light; g.lineWidth = 2; g.setLineDash([7, 4]);
        g.beginPath(); g.moveTo(x(a), Y); g.lineTo(x(b), Y); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
        tag(`population: ${o.before.mean.toFixed(2)}${small ? '' : ' R⊕'}`, x(st) + (hot ? -8 : 8), Y + 22, light, hot ? 'right' : 'left', true);
      }
      if (stage === 'before' || !Number.isFinite(o.seDet)) continue;
      const Yt = y(o.meanDet + o.seDet), Yb = y(o.meanDet - o.seDet);
      g.fillStyle = `rgba(${rgb},0.22)`; g.fillRect(x(a), Yt, x(b) - x(a), Yb - Yt);
      g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x(a), y(o.meanDet)); g.lineTo(x(b), y(o.meanDet)); g.stroke(); g.lineWidth = 1;
      tag(`${overlay ? 'detected: ' : '⟨R⟩ = '}${o.meanDet.toFixed(2)}${small ? '' : ' R⊕'}`, x(st) + (hot ? -8 : 8), Yt - 5, hot ? C.hot : C.cold, hot ? 'right' : 'left');
    }
    g.font = `italic 13px ${FONT}`; g.fillStyle = C.ink2; g.textAlign = 'left'; g.textBaseline = 'bottom';
    g.fillText(`${st} W/m²`, x(st) + 6, y0 - 6);
    if (drag) {
      g.fillStyle = 'rgba(0,0,0,0.06)'; g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); g.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0);
    }
    if (hover) { g.strokeStyle = C.ink; g.beginPath(); g.arc(hover.x, hover.y, 5, 0, 6.2832); g.stroke(); }
    g.restore();
    g.strokeStyle = '#111'; g.strokeRect(x0, y1, x1 - x0, y0 - y1);
  });

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return { X: Math.min(w - m.r, Math.max(m.l, e.clientX - b.left)), Y: Math.min(h - m.b, Math.max(m.t, e.clientY - b.top)) };
  };
  const pick = (X: number, Y: number) => {
    let best: Planet | null = null, bd = 100;
    for (const q of planets) {
      if (!q.detected && !showLost) continue;
      const d = (toX(pop.S[q.i]) - X) ** 2 + (toY(pop.R[q.i]) - Y) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    setHover(best ? { q: best, x: x(pop.S[best.i]), y: y(pop.R[best.i]) } : null);
  };
  const endDrag = () => {
    if (drag && Math.abs(drag.x1 - drag.x0) > 8 && Math.abs(drag.y1 - drag.y0) > 8) {
      const xs = [drag.x0, drag.x1].sort((a, b) => a - b), ys = [drag.y0, drag.y1].sort((a, b) => a - b);
      setZoom({ x: [x.invert(xs[0]), x.invert(xs[1])], y: [y.invert(ys[1]), y.invert(ys[0])] });
    }
    setDrag(null);
  };

  const i = hover?.q.i ?? 0;
  const why = hover && stage !== 'before' && !hover.q.detected ? [
    hover.q.n < cuts.nMin ? `${hover.q.n} of ${cuts.nMin} transits` : '',
    cuts.useSnr && hover.q.snr < cuts.snr ? `S/N below ${cuts.snr}` : '',
    cuts.useDepth && pop.ppm[i] < cuts.ppm ? `depth below ${cuts.ppm} ppm` : '',
  ].filter(Boolean).join(', ') : '';
  return (
    <div className="bias-plot">
      <canvas ref={ref} role="img"
        aria-label={`Planet radius versus absorbed flux. Mean radius of the population: hot ${summary.hot.before.mean.toFixed(2)}, cold ${summary.cold.before.mean.toFixed(2)}; of the detected planets: hot ${summary.hot.meanDet.toFixed(2)}, cold ${summary.cold.meanDet.toFixed(2)} Earth radii.`}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button) return; const { X, Y } = at(e); e.currentTarget.setPointerCapture(e.pointerId); setHover(null); setDrag({ x0: X, y0: Y, x1: X, y1: Y }); }}
        onPointerMove={(e) => { const { X, Y } = at(e); if (drag) setDrag({ ...drag, x1: X, y1: Y }); else pick(X, Y); }}
        onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => { if (!drag) setHover(null); }} onClick={(e) => { const { X, Y } = at(e); pick(X, Y); }}
        onDoubleClick={() => setZoom(null)} />
      {zoom && <button className="btn bias-reset" onClick={() => setZoom(null)}>Reset zoom</button>}
      {hover && (
        <div className="tooltip" style={{ opacity: 1, left: hover.x, top: hover.y, transform: `translate(${hover.x > w / 2 ? 'calc(-100% - 14px)' : '14px'}, ${hover.y < 110 ? '0' : hover.y > h - 110 ? '-100%' : '-50%'})` }}>
          <div className="tt-head">{stage === 'before' ? 'Transiting planet' : hover.q.detected ? 'Detected' : 'Not detected'}</div>
          <dl>
            <dt>Radius</dt><dd>{pop.R[i].toFixed(2)} R⊕</dd>
            <dt>Absorbed flux</dt><dd>{pop.S[i] < 100 ? pop.S[i].toFixed(1) : Math.round(pop.S[i]).toLocaleString('en-US')} W/m²</dd>
            <dt>Period</dt><dd>{pop.P[i].toFixed(1)} d</dd>
            <dt>Transits</dt><dd>{hover.q.n}</dd>
            <dt>Depth</dt><dd>{pop.ppm[i].toFixed(0)} ppm</dd>
            <dt>S/N</dt><dd>{hover.q.snr.toFixed(1)}</dd>
            <dt>Host radius</dt><dd>{pop.Rs[i].toFixed(2)} R⊙</dd>
          </dl>
          {why && <div className="tt-foot">Lost: {why}</div>}
        </div>
      )}
    </div>
  );
}
