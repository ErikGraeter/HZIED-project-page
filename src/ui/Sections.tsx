import type { HziedData } from '../model/types';
import { defaultParams, type ModelState } from '../model/compute';
import { inflationFactor } from '../model/inflation';
import { InflationCurves, OlrSchematic, RadiusDistributions } from './Charts';
import { fmtSigma, signed } from './format';
import { RvSection } from './rv/RvSection';
import { ErrorsSection } from './errors/ErrorsSection';
import { ThresholdSection } from './threshold/ThresholdSection';
import { DurationSection } from './duration/DurationSection';
import { loadDuration, loadErrors } from '../data';

const errorsData = loadErrors();
const durationData = loadDuration();

interface Props { data: HziedData; model: ModelState; reducedMotion: boolean }

function SectionHead({ num, title, lede, id }: { num: string; title: string; lede: string; id: string }) {
  return (
    <div className="section-head">
      <div className="section-num">{num}</div>
      <div>
        <h2 id={id}>{title}</h2>
        <p className="lede">{lede}</p>
      </div>
    </div>
  );
}

export function Sections({ data, model, reducedMotion }: Props) {
  const fid = { ...data.provenance.defaults, envelope: defaultParams(data).envelopeScale };
  const infl1 = 100 * (inflationFactor(1, fid.wrr, data.tables) - 1);
  const infl05 = 100 * (inflationFactor(0.5, fid.wrr, data.tables) - 1);
  const infl3 = 100 * (inflationFactor(3, fid.wrr, data.tables) - 1);
  const hot = model.planets.filter((p) => p.S_abs > model.params.S_thresh);
  const cold = model.planets.length - hot.length;
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
  const dRock = mean(hot.map((p) => p.R_orig));
  const dTr = mean(hot.map((p) => p.R));
  const prov = data.provenance;

  return (
    <main>
      {/* ── 1. Physics ───────────────────────────────────────────────────── */}
      <section className="section" aria-labelledby="physics">
        <SectionHead num="01 Physics" id="physics" title="Runaway greenhouse, inflated planets"
          lede="A rocky planet that absorbs more starlight than its water atmosphere can radiate away loses its oceans to a hot steam envelope, and it looks bigger in transit." />
        <div className="cols">
          <div className="prose">
            <h3>A limit on thermal emission</h3>
            <p>Water vapour is a greenhouse gas whose abundance rises with temperature. On a planet with oceans, warming adds vapour, which traps more heat. Below a critical absorbed flux the planet still finds an equilibrium. The thermal emission of a water-saturated atmosphere, however, levels off near <strong>≈ 280 W m⁻²</strong> almost independently of surface temperature (Nakajima et al. 1992; Goldblatt et al. 2013).</p>
            <p>A planet that absorbs more than that cannot balance its energy budget. The oceans evaporate completely, the surface heats beyond ~1500 K and can melt into a <strong>magma ocean</strong> beneath a thick steam atmosphere. This runaway greenhouse limit is the <strong>inner edge of the habitable zone</strong> (Kasting et al. 1993; Kopparapu et al. 2013).</p>
            <h3>Steam makes planets look larger</h3>
            <p>Once the whole water inventory is airborne, the atmosphere is hot and extended. In transit, a planet appears as large as the level at which its atmosphere becomes opaque to starlight, which lies far above the rocky surface. Turbet et al. (2019, 2020) showed that this <strong>runaway greenhouse radius inflation</strong> makes water-rich planets measurably larger than temperate planets of the same mass.</p>
            <p>The thesis models the effect with AGNI radiative-transfer steam tables over a PALEOS rocky interior (Boer, Nicholls & Lichtenberg 2025) and the Dorn & Lichtenberg (2021) correction for water stored in the magma. For the fiducial water-to-rock ratio of {(fid.wrr * 100).toFixed(1)} %, the transit radius grows by <strong>{infl05.toFixed(1)}&nbsp;%</strong> at 0.5&nbsp;M⊕, <strong>{infl1.toFixed(1)}&nbsp;%</strong> at 1&nbsp;M⊕ and <strong>{infl3.toFixed(1)}&nbsp;%</strong> at 3&nbsp;M⊕.</p>
          </div>
          <div style={{ display: 'grid', gap: 18 }}>
            <OlrSchematic />
            <InflationCurves data={data} fiducial={fid.wrr} />
          </div>
        </div>
      </section>

      {/* ── 2. Statistical signature ─────────────────────────────────────── */}
      <section className="section" aria-labelledby="signature">
        <SectionHead num="02 Signature" id="signature" title="From single planets to a population step"
          lede="A 5–15 % change in radius is smaller than the natural spread among rocky planets. The effect therefore shows up only in the radius distribution of many planets." />
        <div className="cols">
          <RadiusDistributions planets={model.planets} S_thresh={model.params.S_thresh} />
          <div className="prose">
            <p>Rocky planets of 0.5–5 M⊕ span roughly 0.8–1.7 R⊕ because their masses differ. At the fiducial water content a steam envelope adds only about 0.05–0.15 R⊕, so an inflated planet hides inside this spread. The <strong>distribution</strong> does change. On the hot side of the threshold a fraction <em>f</em><sub>rgh</sub> of the planets is lifted, so the mean radius jumps where the absorbed flux crosses the runaway limit.</p>
            <p>In the population shown above ({model.sample.meta.label}, {model.planets.length} planets), the hot-side mean rocky radius is <strong>{dRock.toFixed(3)} R⊕</strong>; with steam envelopes the same planets average <strong>{dTr.toFixed(3)} R⊕</strong>. The {cold} cold-side planets keep their rocky radii. Plotted against absorbed flux, this produces the step that Schlecker et al. (2024) called the <strong>Habitable Zone Inner Edge Discontinuity</strong>.</p>
            <p>Not every hot planet inflates, since some formed dry or lost their water early. The step also competes with selection effects and with any intrinsic radius–flux trend of the population. The HZIED is therefore tested statistically. A one-sided Welch t-test checks whether the mean radius is larger on the hot side of the threshold. Where the step lies can be fitted as well, as shown in the <a href="#threshold">threshold fit</a>.</p>
            <div className="stat-row">
              <div className="stat"><div className="k">Hot planets with steam</div><div className="v">{hot.filter((p) => p.steam).length}<small>/ {hot.length}</small></div></div>
              <div className="stat"><div className="k">Mean radius shift (hot)</div><div className="v">{signed(dTr - dRock, 3)}<small>R⊕</small></div></div>
              <div className="stat"><div className="k">t-test at S_thresh</div><div className="v">{model.test ? fmtSigma(model.test.sigma) : '–'}</div></div>
            </div>
          </div>
        </div>
        <aside className="paper" aria-label="Key paper">
          <div className="paper-k">Key paper</div>
          <div className="paper-main">
            <a className="paper-title" href="https://doi.org/10.3847/PSJ/ad0d10" target="_blank" rel="noopener">Bioverse: The Habitable Zone Inner Edge Discontinuity as an Imprint of Runaway Greenhouse Climates on Exoplanet Demographics</a>
            <div className="paper-au">Martin Schlecker, Dániel Apai, Tim Lichtenberg, et al.</div>
            <p className="paper-note">The paper that proposed the HZIED as a population-level test and showed, with Bioverse, how many planets a survey needs to detect it. This thesis follows its setup and replaces the simulated nearby stars with PLATO's real targets.</p>
          </div>
          <div className="paper-meta">
            <span>The Planetary Science Journal</span>
            <span>5, 3 (2024)</span>
            <a href="https://doi.org/10.3847/PSJ/ad0d10" target="_blank" rel="noopener">doi:10.3847/PSJ/ad0d10 ↗</a>
          </div>
        </aside>
      </section>

      {/* ── 3. PLATO ─────────────────────────────────────────────────────── */}
      <section className="section" aria-labelledby="plato">
        <SectionHead num="03 PLATO" id="plato" title="Testing the HZIED with PLATO"
          lede="ESA's PLATO mission will find small planets around bright stars and measure their radii to a few per cent. Bright hosts also allow radial-velocity masses, which the density version of the test needs." />
        <div className="cols">
          <div className="prose">
            <p><strong>PLATO</strong> (PLAnetary Transits and Oscillations of stars) monitors large fields of bright stars with 26 cameras for years at a time. Its long baselines reach small planets on temperate orbits, and bright hosts allow precise stellar parameters, ages from asteroseismology, and radial-velocity follow-up for masses (Rauer et al. 2014, 2016).</p>
          </div>
          <div className="prose">
            <p>The thesis populates real stars of the <strong>PLATO Input Catalogue</strong> in the first field, LOPS2 (samples P1, P2, P4 and P5), with Bioverse planets and asks whether PLATO's measurements are precise enough to detect the HZIED. The cold side limits the test, because temperate planets on long orbits transit rarely and are the hardest to find. Where the host stars are in space is shown on the <a href="#samples">PLATO stellar samples</a> page.</p>
          </div>
        </div>
        {errorsData && <ErrorsSection data={errorsData} reducedMotion={reducedMotion} />}
      </section>

      {/* ── 4. RV follow-up → normalized density → required sample size ──── */}
      <RvSection data={data} reducedMotion={reducedMotion} />

      {/* ── 5. Mission duration ──────────────────────────────────────────── */}
      {durationData && <DurationSection data={durationData} />}

      {/* ── 6. Bayesian fit of the threshold position ────────────────────── */}
      <ThresholdSection model={model} />

      {/* ── 7. Methods ───────────────────────────────────────────────────── */}
      <section className="section" aria-labelledby="methods">
        <SectionHead num="07 Methods" id="methods" title="Research & methodology"
          lede="The simulation of the manuscript in the order it runs: real PLATO stars, Bioverse planets, steam inflation, PLATO's detection criteria, per-planet measurement errors, and two statistical tests repeated over many surveys." />
        <div className="pipeline six">
          <div className="pipe-step"><div className="n">01 STARS</div><h4>PLATO targets</h4><p>Samples P1, P2, P4 and P5 of the PLATO Input Catalogue (v2.2.0.1) in the first field, LOPS2. FGK hosts 3850–6550 K and ≤ 1.5 M☉, M dwarfs 2300–4200 K, all ≤ 2.15 R☉; L★ from R★ and T_eff.</p></div>
          <div className="pipe-step"><div className="n">02 PLANETS</div><h4>Bioverse population</h4><p>Bergsten et al. (2022) occurrence rates, 0.75–3.5 R⊕, 2 d ≤ P ≤ T/3; isotropic inclinations, Kipping (2013) eccentricities. Pure-silicate masses from Zeng et al. (2016); S_abs = S(1 − A)/4 with A = 0.3.</p></div>
          <div className="pipe-step"><div className="n">03 PHYSICS</div><h4>Steam inflation</h4><p>Above S_thresh = 280 W m⁻² a fraction f_rgh = 1 of the planets ≥ 0.5 M⊕ gets the AGNI + PALEOS steam radius (Boer, Nicholls & Lichtenberg 2025) as a relative correction, w_rr = 0.005. Masses are unchanged. <code>agni_updated</code></p></div>
          <div className="pipe-step"><div className="n">04 SURVEY</div><h4>Detected sample</h4><p>Non-grazing transits (b ≤ 1 − k), transit depth ≥ 50 ppm, 0.5–5 M⊕, 10–2000 W m⁻², at least three transits. Selection uses the inflated radius. <code>_observable_cuts</code></p></div>
          <div className="pipe-step"><div className="n">05 MEASUREMENT</div><h4>Per-planet errors</h4><p>σ_R from the PLATO radius-precision model (Rauer et al. 2025) with the planet's SNR, transit shape G(k,b) and σ_R★; σ_S from the Gaia luminosity and M★; σ_M from the RV semi-amplitude. Observed values are Gaussian draws. <code>measurement_uncertainties</code></p></div>
          <div className="pipe-step"><div className="n">06 STATISTICS</div><h4>Two tests, many surveys</h4><p>The Schlecker et al. (2024) step model against a constant mean, with nested sampling (dynesty); and a one-sided Welch t-test at S_thresh. Each scenario is repeated for 100 surveys; detection power ≥ 90 % counts as a reliable detection.</p></div>
        </div>
        <div className="cols" style={{ marginTop: 26 }}>
          <div className="prose">
            <h3>What is real on this page</h3>
            <p>All planets are Bioverse output. Python exporters run the pipeline's own functions and write the results to the website. Two configurations are in use. The <strong>measurement-error figure</strong> (section 03) and the <strong>mission-duration figure</strong> (section 05) use the setup of the manuscript; the mission-duration curves are the manuscript's own Monte Carlo. The <strong>hero and sections 02 and 06</strong> show an earlier export (exported {prov.export_date}: Dorn & Lichtenberg 2021 correction, depth ≥ {prov.observable_cuts.depth_min_ppm} ppm, f_rgh = {fid.f_rgh}) so that their controls can re-run the inflation live; a unit test checks the browser port against the pipeline (identical planet sets, radii agree to better than 2 × 10⁻⁵).</p>
            <p>The Bayesian threshold fit (section 06) is a <strong>toy model</strong>, computed live from the planets you see: H0 has one mean radius; H1 is a step in mean radius at a free threshold, with S_thresh ~ U(10, 1000) W m⁻² as in the pipeline's H1, uniform priors on both means and a log-uniform intrinsic scatter. The evidence is integrated exactly and the 50 red lines are draws from this posterior, as in the thesis Fig. 5. It is not the thesis inference, which fits the Schlecker et al. (2024) step model with nested sampling.</p>
          </div>
          <div className="table-scroll">
            <table className="prov">
              <thead><tr><th>Element</th><th>Source</th></tr></thead>
              <tbody>
                <tr><td>Planet masses, rocky radii, absorbed flux, host stars</td><td><span className="tag real">model output</span> Bioverse populations ({data.samples.map((s) => s.meta.raw_parquet).join(', ')})</td></tr>
                <tr><td>Steam-inflated transit radii, inflated subset</td><td><span className="tag real">model output</span> pipeline inflation model and its seeded draws, verified in the browser port</td></tr>
                <tr><td>Survey arrival order, N subsample, radius noise</td><td><span className="tag toy">illustrative</span> seeded in the browser (seed {fid.seed})</td></tr>
                <tr><td>Welch t-test in the hero and section 02</td><td><span className="tag real">model output</span> computed live from the radii shown, without measurement errors unless the radius noise is switched on</td></tr>
                <tr><td>ln ΔZ, posterior draws, best fit (section 06)</td><td><span className="tag toy">toy model</span> computed live; not thesis results</td></tr>
                <tr><td>Measurement-error draws and their t-tests (section 03)</td><td><span className="tag real">model output</span> one PLATO population with the pipeline's per-planet σ_R, σ_S, σ_M; noise drawn in the browser</td></tr>
                <tr><td>Z₉₀ and detection power vs observing time (section 05)</td><td><span className="tag real">model output</span> manuscript Monte Carlo, 100 surveys per point; <span className="tag toy">preliminary</span></td></tr>
                <tr><td>3D terrain, oceans, clouds, colours</td><td><span className="tag vis">visual</span> procedural; planets drawn to scale; the steam envelope is drawn ×{fid.envelope ?? 3} thicker by default (labelled), the plot shows model radii</td></tr>
                <tr><td>Outgoing-radiation figure</td><td><span className="tag vis">visual</span> schematic after Goldblatt et al. (2013)</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── References ───────────────────────────────────────────────────── */}
      <section className="section" aria-labelledby="refs">
        <SectionHead num="08 References" id="refs" title="References" lede="Key papers behind the model and the test." />
        <ul className="refs">
          <li className="key"><span className="au">Schlecker, M., Apai, D., Lichtenberg, T., et al. 2024</span>, <span className="ti">Bioverse: The Habitable Zone Inner Edge Discontinuity as an Imprint of Runaway Greenhouse Climates on Exoplanet Demographics</span>, PSJ 5, 3. <a href="https://doi.org/10.3847/PSJ/ad0d10">doi</a></li>
          <li className="key"><span className="au">Turbet, M., Ehrenreich, D., Lovis, C., Bolmont, E., Fauchez, T. 2019</span>, <span className="ti">The runaway greenhouse radius inflation effect</span>, A&A 628, A12. <a href="https://doi.org/10.1051/0004-6361/201935585">doi</a></li>
          <li className="key"><span className="au">Turbet, M., Bolmont, E., Ehrenreich, D., et al. 2020</span>, <span className="ti">Revised mass–radius relationships for water-rich rocky planets more irradiated than the runaway greenhouse limit</span>, A&A 638, A41. <a href="https://doi.org/10.1051/0004-6361/201937151">doi</a></li>
          <li><span className="au">Bixel, A., & Apai, D. 2021</span>, Bioverse simulation framework, AJ 161, 228.</li>
          <li><span className="au">Boer, P., Nicholls, H., & Lichtenberg, T. 2025</span>, <span className="ti">Steam atmospheres of rocky exoplanets from 2 to 20 Earth masses with AGNI radiative transfer over a PALEOS rocky interior</span>, ApJ 987, 172.</li>
          <li><span className="au">Dorn, C., & Lichtenberg, T. 2021</span>, <span className="ti">Hidden water in magma ocean exoplanets</span>, ApJL 922, L4. <a href="https://doi.org/10.3847/2041-8213/ac33af">doi</a></li>
          <li><span className="au">Bergsten, G. J., Pascucci, I., Mulders, G. D., et al. 2022</span>, <span className="ti">The demographics of Kepler's Earths and super-Earths into the habitable zone</span>, AJ 164, 190. <a href="https://doi.org/10.3847/1538-3881/ac8fea">doi</a></li>
          <li><span className="au">Zeng, L., Sasselov, D. D., & Jacobsen, S. B. 2016</span>, <span className="ti">Mass–radius relation for rocky planets based on PREM</span>, ApJ 819, 127. <a href="https://doi.org/10.3847/0004-637X/819/2/127">doi</a></li>
          <li><span className="au">Kopparapu, R. K., Ramirez, R., Kasting, J. F., et al. 2013</span>, <span className="ti">Habitable zones around main-sequence stars: new estimates</span>, ApJ 765, 131. <a href="https://doi.org/10.1088/0004-637X/765/2/131">doi</a></li>
          <li><span className="au">Kasting, J. F., Whitmire, D. P., & Reynolds, R. T. 1993</span>, <span className="ti">Habitable zones around main sequence stars</span>, Icarus 101, 108.</li>
          <li><span className="au">Goldblatt, C., Robinson, T. D., Zahnle, K. J., & Crisp, D. 2013</span>, <span className="ti">Low simulated radiation limit for runaway greenhouse climates</span>, Nature Geoscience 6, 661.</li>
          <li><span className="au">Nakajima, S., Hayashi, Y.-Y., & Abe, Y. 1992</span>, <span className="ti">A study on the "runaway greenhouse effect" with a one-dimensional radiative–convective equilibrium model</span>, J. Atmos. Sci. 49, 2256.</li>
          <li><span className="au">Rauer, H., Catala, C., Aerts, C., et al. 2014</span>, <span className="ti">The PLATO 2.0 mission</span>, Exp. Astron. 38, 249.</li>
          <li><span className="au">Rauer, H., Aerts, C., Cabrera, J., et al. 2025</span>, <span className="ti">The PLATO mission</span>, Exp. Astron. 59, 26.</li>
          <li><span className="au">Montalto, M., Piotto, G., Marrese, P. M., et al. 2021</span>, <span className="ti">The all-sky PLATO input catalogue</span>, A&A 653, A98.</li>
          <li><span className="au">Kipping, D. M. 2013</span>, <span className="ti">Parametrizing the exoplanet eccentricity distribution with the beta distribution</span>, MNRAS 434, L51.</li>
          <li><span className="au">Rauer, H., Aerts, C., Cabrera, J., & the PLATO Team 2016</span>, <span className="ti">The PLATO mission</span>, Astron. Nachr. 337, 961. <a href="https://doi.org/10.1002/asna.201612408">doi</a></li>
          <li><span className="au">Gaia Collaboration, Smart, R. L., et al. 2021</span>, <span className="ti">Gaia Early Data Release 3: The Gaia Catalogue of Nearby Stars</span>, A&A 649, A6.</li>
          <li><span className="au">Pepe, F., Cristiani, S., Rebolo, R., et al. 2021</span>, <span className="ti">ESPRESSO at VLT: on-sky performance and first results</span>, A&A 645, A96.</li>
          <li><span className="au">Agol, E., Dorn, C., Grimm, S. L., et al. 2021</span>, <span className="ti">Refining the transit-timing and photometric analysis of TRAPPIST-1: masses, radii, densities, dynamics, and ephemerides</span>, PSJ 2, 1.</li>
          <li><span className="au">Lovis, C., & Fischer, D. A. 2010</span>, <span className="ti">Radial velocity techniques for exoplanets</span>, in Exoplanets, ed. S. Seager (Univ. of Arizona Press), 27.</li>
          <li><span className="au">Speagle, J. S. 2020</span>, <span className="ti">dynesty: a dynamic nested sampling package for estimating Bayesian posteriors and evidences</span>, MNRAS 493, 3132.</li>
        </ul>
      </section>

      <footer className="site-footer">
        <span>HZIED research homepage, data export {prov.export_date}{prov.repo_commit ? <>, pipeline commit <code>{prov.repo_commit}</code>{prov.repo_uncommitted_changes ? ' (with uncommitted changes)' : ''}</> : null}</span>
        <span>Fiducial: S_thresh = {fid.S_thresh} W m⁻², wrr = {(fid.wrr * 100).toFixed(1)} %, f_rgh = {fid.f_rgh}, seed {fid.seed}</span>
      </footer>
    </main>
  );
}
