#!/usr/bin/env python3
"""Mean radii of 1000 simulated PLATO surveys before and after the normalisation (selection-bias page).

Bioverse runs of P1 + P4 + P5 (LOPS2, 4 yr, S/N >= 7.1, third transit counted from its own time, radius errors 3 %, flux
errors 5 %), without and with a HZIED (AGNI steam atmospheres).  Every planet is normalised to its own limit
R sqrt(7.1 / SNR), equations (E1) and (E2); planets with a limit above 1.5 Earth radii are left out of the normalised sample.
Same calculation as the last section of selection_bias/single_star_detection_limit.ipynb of the analysis repository.

    <bioverse environment>/bin/python scripts/export_survey_means.py --repo <HZIED repository>

Writes src/data/survey_means.json: per sample, population and radius the number of planets and the mean radius of the hot
and cold side of every survey, the standard deviation of the planets, and the means in flux bins of all surveys.
"""
import argparse
import json
import sys
import warnings
from pathlib import Path

warnings.filterwarnings('ignore')
parser = argparse.ArgumentParser()
parser.add_argument('--repo', required=True)
ROOT = Path(parser.parse_args().repo).resolve()
sys.path[:0] = [str(ROOT / 'selection_bias_correction'), str(ROOT / 'src'), str(ROOT)]
import sbv_methods as m  # noqa: E402  (sets the paths and one thread)
import sbv_study as s  # noqa: E402
import numpy as np  # noqa: E402

N, T, LIMIT_MAX = 1000, 4., 1.5
EDGES = [2000, 1100, 600, 400, 280, 170, 90, 40, 10]
planets, seeds = s.planets('test', N)
out = dict(n_surveys=N, years=T, edges=EDGES, samples={})
for name, codes in {'P4': (4,), 'P5': (5,), 'all': (1, 4, 5)}.items():
    for key, inflation in (('null', None), ('hzied', s.AGNI)):
        o = m.observe(planets, seeds, T, codes, inflation=inflation, noise='mission_goal')
        lim = np.clip(o.c, m.R_LO, .999 * m.R_HI)
        o['norm'] = m.R_LO * (m.R_HI / m.R_LO)**(np.log(o.R / lim) / np.log(m.R_HI / lim))
        for column, d in (('R', o), ('norm', o[o.c < LIMIT_MAX])):
            sides = {}
            for side, k in (('hot', d.hot), ('cold', ~d.hot)):
                g, v = d.g[k].to_numpy(), d[column][k].to_numpy()
                n = np.bincount(g, minlength=N)
                mean = np.bincount(g, v, N) / np.maximum(n, 1)
                sides[side] = dict(n=n.tolist(), mean=[round(float(x), 4) for x in mean], sd=round(float(v.std(ddof=1)), 4))
            bins = []
            for hi, lo in zip(EDGES[:-1], EDGES[1:]):
                v = d[column][(d.S <= hi) & (d.S > lo)]
                bins.append(dict(S=round(float(np.sqrt(hi * lo)), 1), mean=round(float(v.mean()), 4), se=round(float(v.sem()), 4)))
            out['samples'].setdefault(name, {}).setdefault(key, {})[column] = dict(**sides, bins=bins)
            h, c = (d[column][k].mean() for k in (d.hot, ~d.hot))
            print(f'{name:4s}{key:6s}{column:5s} hot {h:.4f} cold {c:.4f} diff {h - c:+.4f}')
target = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'survey_means.json'
target.write_text(json.dumps(out, separators=(',', ':')))
print(target.stat().st_size, 'bytes')
