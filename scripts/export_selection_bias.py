#!/usr/bin/env python3
"""Export the null populations of the Selection bias page (#selection-bias).

Run in the pipeline's environment (pandas, astropy):
    ~/miniforge3/envs/bioverse-hzied/bin/python scripts/export_selection_bias.py

Input:  Thesis/scripts/plato_rs_sample/site_raw/{all,rocky}/seed_*.parquet from make_site_raw.py
        (Bioverse planets on the PLATO LOPS2 samples P1, P4, P5; transiting; no steam inflation;
        P = 2-2500 d).
        S/N ingredients from HZIED/src/measurement_uncertainties.py, method 'optimistic', the
        detection S/N of the pipeline (detection_snr): PIC BOL random+systematic noise, limb-darkened
        depth, 93 % duty cycle, transits counted from the orbital phase.  Grazing transits
        (|b| > 1 - k) are removed as in pipeline._observable_cuts.
Output: src/data/selection_bias.bin.gz          5 realisations, all masses, float32 columns
        src/data/selection_bias_pooled.bin.gz   100 realisations, 0.5-5 M_earth, uint16 columns
        *_meta.json                             layout and provenance
"""
import gzip, json, subprocess, sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

SITE = Path(__file__).resolve().parents[1]
THESIS = SITE.parent
RAW = THESIS / 'scripts/plato_rs_sample/site_raw'
sys.path[:0] = [str(THESIS / 'HZIED/src'), str(THESIS / 'HZIED')]
import measurement_uncertainties as mu

S_EARTH = 238.                                    # bioverse CONST['S_Earth'], W m^-2 (A = 0.3, global mean)
RSUN = mu.R_SUN_M / mu.R_EARTH_M
SAMPLES = ['P1', 'P4', 'P5']
T_REF = 4.                                        # yr, for the reference values of the unit test
OUT = SITE / 'src/data'
# t1: first mid-transit in units of the period; LD: mid-transit depth / k^2
COLS = ['R', 'S', 'P', 'T', 'nsr', 'M', 'Rs', 'L', 't1', 'LD']


def load(folder):
    frames = [pd.read_parquet(f).assign(real=k) for k, f in enumerate(sorted((RAW / folder).glob('seed_*.parquet')))]
    df = pd.concat(frames, ignore_index=True)
    n0 = len(df)
    df = mu.assign_radius_uncertainty(df, mu.DETECTION_SNR_METHOD, T_REF, sigma_rstar_frac=mu.SIGMA_RSTAR_FRAC)
    df = df[~df['grazing']].reset_index(drop=True)
    x = pd.DataFrame(dict(R=df['R'], S=df['S_abs'], P=df['P'], T=df['T14_h'], nsr=df['noise_1h_ppm'], M=df['M'], Rs=df['R_st'],
                          L=df['L_st'], t1=df['t_first_d'] / df['P'], LD=df['LD'], sample=df['sample'], real=df['real'],
                          snr=df['snr'], N_tr=df['N_tr']))
    assert np.isfinite(x[COLS].to_numpy()).all(), 'missing values'
    # the S/N of the page (src/model/selection.ts) from the exported columns
    n = np.floor(T_REF * 365.25 / x['P'] - x['t1']) + 1
    n = n.where(n > 0, 0)
    snr = 1e6 * (x['R'] / (x['Rs'] * RSUN)) ** 2 * x['LD'] / x['nsr'] * np.sqrt(mu.DUTY_CYCLE * n * x['T'])
    assert (n == x['N_tr']).all() and np.allclose(snr, x['snr'], rtol=1e-9), 'S/N differs from detection_snr'
    print(f'{folder}: {len(frames)} realisations, {n0} transiting, {len(x)} not grazing, NSR median {x["nsr"].median():.0f} ppm')
    return x, len(frames)


commit = subprocess.run(['git', '-C', str(THESIS / 'HZIED'), 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip()
prov = dict(source='scripts/plato_rs_sample/site_raw', generator='make_site_raw.py', export_date=date.today().isoformat(),
            snr=f"measurement_uncertainties.detection_snr, method '{mu.DETECTION_SNR_METHOD}'", pipeline_commit=f'{commit} with uncommitted changes')

# 5 realisations
x, nreal = load('all')
parts, blocks, start = [], [], 0
for s in SAMPLES:
    for k in range(nreal):
        q = x[(x['sample'] == s) & (x['real'] == k)]
        parts.append(q)
        blocks.append(dict(sample=s, real=k, start=start, n=len(q)))
        start += len(q)
q = pd.concat(parts)
(OUT / 'selection_bias.bin.gz').write_bytes(gzip.compress(q[COLS].to_numpy('<f4').T.tobytes(), 9, mtime=0))
first = x[(x['sample'] == 'P5') & (x['real'] == 0)].head(20)
(OUT / 'selection_bias_meta.json').write_text(json.dumps(dict(
    n=start, columns=COLS, samples=SAMPLES, realisations=nreal, blocks=blocks, rsun_in_rearth=RSUN, s_earth_abs=S_EARTH,
    duty_cycle=mu.DUTY_CYCLE, ld_u=mu.LD_U, s_thresh=280., window=[10., 2000.], provenance=prov), indent=1) + '\n')
(SITE / 'tests/selection_reference.json').write_text(json.dumps(dict(
    about='snr and N_tr of detection_snr for the first planets of P5, realisation 1', years=T_REF,
    snr=first['snr'].tolist(), N_tr=first['N_tr'].tolist()), indent=1) + '\n')

# 100 pooled realisations
x, nreal = load('rocky')
assert nreal == 100
PCOLS = [c for c in COLS if c != 'M']          # M is inside the mass range for all
x['sample'] = pd.Categorical(x['sample'], SAMPLES)
x = x.sort_values(['sample', 'real'], kind='stable')
blocks, start = [], 0
for s in SAMPLES:
    n = int((x['sample'] == s).sum())
    blocks.append(dict(sample=s, real=0, start=start, n=n))
    start += n
scale, raw = {}, b''
for c in PCOLS:
    v = x[c].to_numpy(float)
    lo, hi, log = float(v.min()), float(v.max()), c not in ('t1', 'LD')
    u = np.log(v / lo) / np.log(hi / lo) if log else (v - lo) / (hi - lo)
    scale[c] = dict(lo=lo, hi=hi, log=log)
    raw += np.round(u * 65535).astype('<u2').tobytes()
(OUT / 'selection_bias_pooled.bin.gz').write_bytes(gzip.compress(raw, 9, mtime=0))
(OUT / 'selection_bias_pooled_meta.json').write_text(json.dumps(dict(
    n=start, columns=PCOLS, scale=scale, blocks=blocks, pooled=nreal, provenance=prov), indent=1) + '\n')
