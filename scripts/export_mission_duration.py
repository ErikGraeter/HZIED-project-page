#!/usr/bin/env python3
"""
export_mission_duration.py — HZIED significance vs observing time for the
"Mission duration" section of the website.

Reads the Monte Carlo of the manuscript's Results figures (read-only):
    <publication>/figures/results/data/hzied_results_scenarios_P1P2P4P5_50ppm_nodl21.csv
written by figures/results/hzied_results_simulations.py (100 realisations;
one field 1–10 yr, three fields × 2 yr; three uncertainty scenarios).

Z_90 and its 16–84 % bootstrap band are computed with the manuscript's own
results_common.summarize_significance, so the website curves are identical to
hzied_significance_{photometry,density}_one_field_10yr and
hzied_significance_one_field_6yr_vs_three_fields_2yr.  The per-realisation
significances Z = Φ⁻¹(1 − p) are exported too, so the browser can show the
detection power at any significance level.

Usage (in the bioverse-hzied conda environment):
    python scripts/export_mission_duration.py --publication ~/Thesis/publication
    → src/data/hzied_duration.json
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

WEBSITE_DIR = Path(__file__).resolve().parent.parent
VARIANTS = ['radius_mission_goal', 'radius_optimistic', 'radius_pessimistic',
            'density_mission_goal', 'density_optimistic', 'density_pessimistic']


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--publication', required=True, type=Path, help='path to the publication folder')
    ap.add_argument('--out', type=Path, default=WEBSITE_DIR / 'src' / 'data' / 'hzied_duration.json')
    args = ap.parse_args()
    results = (args.publication / 'figures' / 'results').resolve()
    sys.path.insert(0, str(results.parent))
    sys.path.insert(0, str(results))

    import pandas as pd
    import results_common as rc

    name = rc.DATA_NAME
    sims = pd.read_csv(results / 'data' / f'{name}.csv')
    meta = json.loads((results / 'data' / f'{name}.json').read_text())
    sims = sims[sims['variant'].isin(VARIANTS)]

    series = []
    for (schedule, variant), grp in sims.groupby(['schedule', 'variant'], sort=False):
        summ = rc.summarize_significance(grp, ('mission_time_yr',), exceeded_fractions=(0.9, 0.5))
        summ = summ.sort_values('mission_time_yr')
        times = summ['mission_time_yr'].tolist()
        z_real, n_pl, n_cold, n_hot = [], [], [], []
        for t in times:
            g = grp[grp['mission_time_yr'] == t].sort_values('realisation')
            z = rc.significance(g)
            z_real.append([None if not np.isfinite(v) else round(float(v), 2) for v in z])
            n_pl.append(float(np.median(g['n_planets'])))
            n_cold.append(float(np.median(g['n_cold'])))
            n_hot.append(float(np.median(g['n_hot'])))
        r2 = lambda col: [round(float(v), 3) for v in summ[col]]
        first = grp.iloc[0]
        series.append(dict(
            schedule=schedule, variant=variant, observable=first['observable'],
            scenario=first['uncertainty_scenario'], times=times,
            Z90=r2('Z90'), Z90_low=r2('Z90_low'), Z90_high=r2('Z90_high'), Z50=r2('Z50'),
            n_planets=n_pl, n_cold=n_cold, n_hot=n_hot, z=z_real,
        ))

    cfg = meta.get('configuration', {})
    out = dict(
        schema=1,
        provenance=dict(
            source=f'publication/figures/results/data/{name}.csv',
            script=meta.get('script'), created_utc=meta.get('created_utc'),
            hzied_commit=meta.get('hzied_commit'),
            hzied_uncommitted_science_files=bool(meta.get('hzied_uncommitted_science_files')),
        ),
        config=dict(
            n_realisations=cfg.get('N_SEEDS'), samples=cfg.get('SAMPLE'), S_thresh=cfg.get('S_THRESH'),
            wrr=cfg.get('WRR'), f_rgh=cfg.get('F_RGH'), inflation=cfg.get('RADIUS_INFLATION'),
            use_dl21=cfg.get('USE_DL21'), depth_min_ppm=cfg.get('DEPTH_MIN_PPM'),
            M_min=cfg.get('M_MIN'), M_max=cfg.get('M_MAX'), non_grazing=cfg.get('NON_GRAZING_CUT'),
            scenarios=cfg.get('SCENARIOS'), schedules=cfg.get('SCHEDULES'),
        ),
        series=series,
    )
    args.out.write_text(json.dumps(out, separators=(',', ':')))
    print(f'wrote {args.out}  ({len(series)} series, {args.out.stat().st_size / 1024:.0f} kB)')
    for s in series:
        if s['schedule'] == 'one_field':
            print(f"  {s['variant']:24s} Z90: " + ' '.join(f'{z:5.2f}' for z in s['Z90']))


if __name__ == '__main__':
    main()
