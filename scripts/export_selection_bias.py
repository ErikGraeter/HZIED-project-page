#!/usr/bin/env python3
"""Export the null population of the Selection bias page (#selection-bias).

Input:  Thesis/scripts/plato_rs_sample/population.json, written by make_population.py
        (Bioverse planets on the PLATO LOPS2 samples P1, P4, P5; transiting planets only;
        no steam inflation; P = 2-2500 d; 5 realisations).
Output: src/data/selection_bias.bin.gz      float32 columns, sample by sample, realisation by realisation
        src/data/selection_bias_meta.json   layout and provenance

population.json rounds every column to 5 decimals, which leaves the transit depth with
steps of 10 ppm.  The stellar radius is therefore recovered from the absorbed flux,
    L = S_abs / S_EARTH * a^2,   a^3 = M_st P^2,   R_st = sqrt(L) (5778 K / T_eff)^2,
and the depth (R / R_st)^2 is checked against the rounded one for every planet.
"""
import gzip, json
from datetime import date
from pathlib import Path

import numpy as np

SITE = Path(__file__).resolve().parents[1]
SRC = SITE.parent / 'scripts/plato_rs_sample/population.json'
S_EARTH = 238.                     # bioverse CONST['S_Earth'], W m^-2 (A = 0.3, global mean)
RSUN = 6.9634e10 / 6.371e8         # R_sun in R_earth, bioverse CONST
COLS = ['R', 'S', 'P', 'T', 'nsr', 'M', 'Rs', 'L']
SAMPLES = ['P1', 'P4', 'P5']

pop = json.loads(SRC.read_text())
parts, blocks, worst = [], [], 0.
start = 0
for s in SAMPLES:
    for k, rec in enumerate(pop[s]):
        r = {c: np.asarray(v, float) for c, v in rec.items()}
        a = (r['Ms'] * (r['P'] / 365.25) ** 2) ** (1 / 3)
        Rs = np.sqrt(r['S'] / S_EARTH) * a * (5778. / r['Teff']) ** 2
        depth = (r['R'] / (Rs * RSUN)) ** 2
        excess = np.abs(depth - r['dep']) - 5e-6      # beyond the rounding step of the JSON
        worst = max(worst, float((excess / depth).max()))
        parts.append(np.column_stack([r['R'], r['S'], r['P'], r['T'] * 24., r['nsr'], r['M'], Rs, r['S'] / S_EARTH * a ** 2]))
        blocks.append(dict(sample=s, real=k, start=start, n=len(Rs)))
        start += len(Rs)
assert worst < 1e-3, f'recovered depths disagree with the rounded ones: {worst:.2e}'
x = np.concatenate(parts).astype('<f4')
assert np.isfinite(x).all()
out = SITE / 'src/data'
(out / 'selection_bias.bin.gz').write_bytes(gzip.compress(x.T.tobytes(), 9, mtime=0))
(out / 'selection_bias_meta.json').write_text(json.dumps(dict(
    n=start, columns=COLS, samples=SAMPLES, realisations=len(pop['P1']), blocks=blocks,
    rsun_in_rearth=RSUN, s_earth_abs=S_EARTH, s_thresh=280., window=[10., 2000.],
    provenance=dict(source='scripts/plato_rs_sample/population.json', generator='make_population.py',
                    export_date=date.today().isoformat(), max_rel_depth_residual=round(worst, 6))), indent=1) + '\n')
print(start, 'planets, max relative depth residual beyond rounding', worst)
