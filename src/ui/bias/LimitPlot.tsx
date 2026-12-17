// Radius limits of both cuts versus absorbed flux for three example stars, from
// the closed forms of the page.  Lines end where too few transits fit in.

import { HOSTS, R_ROCKY, rMinApprox, rMinDepth, sMinTransits, type Cuts } from '../../model/selection';

const W = 760, H = 330, m = { l: 46, r: 14, t: 14, b: 40 };
const S0 = 1e5, S1 = 10, Y0 = 0.2, Y1 = 2.2;
const X = (S: number) => m.l + (Math.log(S0 / S) / Math.log(S0 / S1)) * (W - m.l - m.r);
const Y = (R: number) => H - m.b - ((Math.min(R, 9) - Y0) / (Y1 - Y0)) * (H - m.t - m.b);
const COLOR = ['#e8604c', '#f2cf8e', '#9cc9ff'];

export function LimitPlot({ cuts, rsun }: { cuts: Cuts; rsun: number }) {
  return (
    <figure className="ba">
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Smallest detectable planet radius versus absorbed flux for an M dwarf, the Sun and a large G star">
          <defs><clipPath id="lim-clip"><rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} /></clipPath></defs>
          <rect x={m.l} width={W - m.l - m.r} y={Y(R_ROCKY[1])} height={Y(R_ROCKY[0]) - Y(R_ROCKY[1])} fill="rgba(246,236,222,0.08)" />
          <text className="lbl" x={m.l + 8} y={Y(R_ROCKY[1]) + 15}>radii of the test, 0.5 to 5 M⊕</text>
          <g className="grid">{[0.5, 1, 1.5, 2].map((v) => <line key={v} x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} />)}</g>
          <g className="axis">
            {[0.5, 1, 1.5, 2].map((v) => <text key={v} x={m.l - 6} y={Y(v) + 3.5} textAnchor="end">{v}</text>)}
            {[1e5, 1e4, 1000, 100, 10].map((v) => <text key={v} x={X(v)} y={H - m.b + 16} textAnchor={v === 10 ? 'end' : v === 1e5 ? 'start' : 'middle'}>{v >= 1e4 ? `${v / 1000}k` : v}</text>)}
          </g>
          <text className="lbl" x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle">{'← hotter\u00a0\u00a0\u00a0 absorbed flux S_abs [W m⁻²]\u00a0\u00a0\u00a0 colder →'}</text>
          <text className="lbl" transform={`translate(11 ${(H - m.b + m.t) / 2}) rotate(-90)`} textAnchor="middle">smallest detectable radius [R⊕]</text>
          <line x1={X(280)} x2={X(280)} y1={m.t} y2={H - m.b} stroke="var(--warm-white)" strokeDasharray="5 4" opacity={0.8} />
          <g clipPath="url(#lim-clip)" fill="none">
            {HOSTS.map((h, k) => {
              const end = Math.min(S0, Math.max(S1, cuts.nMin ? sMinTransits(h.R, h.Teff, h.M, cuts.years, cuts.nMin) : S1));
              const pts = Array.from({ length: 41 }, (_, j) => S0 * (end / S0) ** (j / 40));
              const last = rMinApprox(h.R, h.Teff, h.nsr, end, cuts.years, cuts.snr), dep = rMinDepth(h.R, cuts.ppm, rsun);
              return (
                <g key={h.name} stroke={COLOR[k]} strokeWidth={2}>
                  <path d={pts.map((S, j) => `${j ? 'L' : 'M'}${X(S)} ${Y(rMinApprox(h.R, h.Teff, h.nsr, S, cuts.years, cuts.snr))}`).join('')} />
                  <path d={`M${X(S0)} ${Y(dep)}L${X(end)} ${Y(dep)}`} strokeDasharray="6 4" />
                  {end > S1 * 1.01 && <><circle cx={X(end)} cy={Y(last)} r={3.5} fill="var(--bg)" /><circle cx={X(end)} cy={Y(dep)} r={3.5} fill="var(--bg)" /></>}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <figcaption>
        {HOSTS.map((h, k) => <span key={h.name}><i className="lg-line" style={{ borderColor: COLOR[k] }} /> {h.name}, {h.R} R☉</span>)}
        <span>solid: S/N ≥ {cuts.snr} from (12c)</span>
        <span><i className="lg-dash" style={{ borderColor: 'var(--ink-2)' }} /> δ ≥ {cuts.ppm} ppm from (13b)</span>
        <span>circles: fewer than {cuts.nMin} transits in {cuts.years} yr beyond this flux, from (14)</span>
      </figcaption>
    </figure>
  );
}
