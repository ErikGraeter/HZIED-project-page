#!/usr/bin/env python3
"""Example of the selection-bias page: one P5 star and draws of 100 planets around it.

Planets come from the Bioverse occurrence model (Bergsten et al. 2022, extrapolated to long periods) and the
Zeng et al. (2016) mass-radius relation, 0.5 to 5 Earth masses, absorbed flux 10 000 to 10 W/m^2, no HZIED.
Same star and planet step as selection_bias/single_star_detection_limit.ipynb of the analysis repository.

    <bioverse environment>/bin/python scripts/export_star_example.py --repo <HZIED repository>

Writes src/data/star_example.json: star, draws (S, R, P [d], t1 [periods]), 6000 planets of the flux window for the
normalised radius and hot - cold mean radii of a large sample.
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
sys.path[:0] = [str(ROOT), str(ROOT / 'src'), str(ROOT / 'selection_bias_correction')]
import sbc_config  # noqa: E402,F401  (paths, one thread)
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from bioverse.classes import Table  # noqa: E402
from bioverse.functions import assign_mass, create_planets_bergsten  # noqa: E402
import sbc_completeness as cm  # noqa: E402

T, SNR, PPM, S_EARTH, YEAR = 4., 7.1, 50., 238., 365.25
S_HI, S_LO, WINDOW, S_THRESH = 1e4, 10., (20., 2000.), 280.
N, DRAWS, SEED, N_LARGE, N_MANY = 100, 20, 42, 150_000, 6000

stars = cm.target_stars(['P5']).dropna()
near = stars[(abs(stars.R_st - 1.2) < .01) & (abs(stars.M_st - 1.08) < .02)]
star = near.iloc[(near.nsr - near.nsr.quantile(.25)).abs().argmin()]
catalogue = pd.read_parquet(ROOT / 'data' / 'processed' / 'plato_P5_stars.parquet')
extra = catalogue[catalogue.pic_id == star.pic_id].iloc[0]


def flux(P):
    return S_EARTH * star.L_st / (star.M_st * (P / YEAR)**2)**(2 / 3)


def draw(n, seed):
    copies = 20 * n if n < 1000 else 6 * n
    d = Table()
    for c in ('R_st', 'M_st', 'L_st'):
        d[c] = np.full(copies, float(star[c]))
    d['starID'] = np.arange(copies)
    P_max = YEAR * np.sqrt((S_EARTH * star.L_st / S_LO)**1.5 / star.M_st)
    d = assign_mass(create_planets_bergsten(d, R_min=.75, R_max=3.5, P_min=2, P_max=P_max, seed=seed), mr_relation='Zeng2016', seed=seed)
    p = pd.DataFrame({c: np.asarray(d[c], float) for c in ('P', 'R', 'M')})
    p['S'] = flux(p.P)
    p = p[p.M.between(.5, 5) & p.S.between(S_LO, S_HI)].iloc[:n].reset_index(drop=True)
    assert len(p) == n, len(p)
    p['t1'] = np.random.default_rng(seed).random(n)
    return p


def r_min(S):                                      # equation (5) of the page
    return 1.10 * star.R_st * np.sqrt(star.T_eff_st / 5778) * np.sqrt(star.nsr / 129) * (S / 280)**-.125 * (T / 4)**-.25 * np.sqrt(SNR / 7.1)


big, large = draw(N_LARGE, 1), {}
three = (big.t1 + 2) * big.P <= T * YEAR
for wname, w in (('all', big.S > 0), ('window', big.S.between(*WINDOW))):
    for cut, k in (('none', big.S > 0), ('snr', three & (big.R >= r_min(big.S))), ('depth', three & (big.R >= star.R_st * 109.2 * np.sqrt(PPM * 1e-6)))):
        h, c = big.R[w & k & (big.S > S_THRESH)], big.R[w & k & (big.S <= S_THRESH)]
        large[f'{wname}_{cut}'] = dict(dR=round(h.mean() - c.mean(), 4), se=round(float(np.hypot(h.sem(), c.sem())), 4))
many = big[big.S.between(*WINDOW)].iloc[:N_MANY]           # window planets for the normalised radius
r = lambda x, d: [round(float(v), d) for v in x]
out = dict(
    star=dict(sample='P5', R=round(float(star.R_st), 3), M=round(float(star.M_st), 3), Teff=round(float(star.T_eff_st)), L=round(float(star.L_st), 3), nsr=round(float(star.nsr), 1),
              V=round(float(extra['plato_v_mag']), 1) if 'plato_v_mag' in extra else None, distance_pc=round(float(extra['d'])) if 'd' in extra else None),
    years=T, n_large=N_LARGE, large=large,
    many=dict(S=r(many.S, 1), R=r(many.R, 3), three=[int(v) for v in (many.t1 + 2) * many.P <= T * YEAR]),
    draws=[(lambda p: dict(S=r(p.S, 2), R=r(p.R, 4), P=r(p.P, 2), t1=r(p.t1, 4)))(draw(N, SEED + k)) for k in range(DRAWS)])
target = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'star_example.json'
target.write_text(json.dumps(out, separators=(',', ':')))
print(json.dumps({k: v for k, v in out.items() if k not in ('draws', 'many')}, indent=1), target.stat().st_size, 'bytes', [c for c in catalogue.columns][:30])
d0 = draw(N, SEED); print('first draw: hot', (d0.S > 280).sum(), 'cold', (d0.S <= 280).sum(), 'in window', d0.S.between(*WINDOW).sum())
