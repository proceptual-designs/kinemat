"""Score every method on every track.
Samples: against the exact truth. Real clips: against a consensus reference (on each frame, the position that at
least MIN_AGREE methods agree on within max(3 px, r/3)); frames without a consensus are not scored.
Writes consensus/<id>.json (the reference) and summary.json."""
import json, glob, os, math, sys
import numpy as np

H = os.path.dirname(os.path.abspath(__file__))
SC = 'C:/dev/kinemat/public/sample-clips/'
DIRS = ['results', 'results_cv', 'results_v2,v2-gray']
MIN_AGREE = 4
os.makedirs(H + '/consensus', exist_ok=True)

tracks = {}
for d_ in DIRS:
    for f in glob.glob(f'{H}/{d_}/*.json'):
        d = json.load(open(f))
        key = d['clip'] + '__' + d['track']
        if key not in tracks:
            tracks[key] = {k: v for k, v in d.items() if k != 'runs'}; tracks[key]['runs'] = {}
        tracks[key]['runs'].update(d['runs'])


def jitter(pts):
    """RMS distance from a local quadratic through each run of 7 consecutive marks (model-free noise)."""
    res = []
    for i in range(3, len(pts) - 3):
        win = pts[i - 3:i + 4]
        if any(p is None for p in win):
            continue
        t = np.arange(-3, 4)
        for c in (0, 1):
            y = np.array([p[c] for p in win])
            if np.ptp(y) == 0 and c == 0:
                pass
            coef = np.polyfit(t, y, 2)
            res.append(y[3] - np.polyval(coef, 0))
    return float(np.sqrt(np.mean(np.square(res)))) if res else float('nan')


summary = {}
for key, d in sorted(tracks.items()):
    n, r = d['frames'], d['r']
    runs = d['runs']
    if key.startswith('sample-'):
        t = json.load(open(SC + d['clip'][7:] + '.json'))
        truth = t['positions'] if d['track'] == 'a' else t['positions2']
        ref = [p if p and 0 <= p[0] <= t['width'] and 0 <= p[1] <= t['height'] else None for p in truth]
        tol = 5.0
    else:
        tol = max(3.0, r / 3)
        ref = [None] * n
        for i in range(d['from'], n):
            pts = [run['pts'][i] for run in runs.values() if run['pts'][i]]
            best, bc = None, 0
            for p in pts:
                near = [q for q in pts if math.hypot(q[0] - p[0], q[1] - p[1]) <= tol]
                if len(near) > bc:
                    bc, best = len(near), near
            if bc >= MIN_AGREE:
                ref[i] = [sum(q[0] for q in best) / bc, sum(q[1] for q in best) / bc]
        json.dump({'ref': ref, 'tol': tol}, open(f'{H}/consensus/{key}.json', 'w'))
    scored = [i for i in range(d['from'] + 1, n) if ref[i]]
    row = {'r': r, 'scored': len(scored), 'methods': {}}
    for m, run in runs.items():
        ok = 0; errs = []; first_bad = None
        for i in scored:
            p = run['pts'][i]
            if p is None:
                if first_bad is None: first_bad = i
                continue
            e = math.hypot(p[0] - ref[i][0], p[1] - ref[i][1])
            good = e <= (tol if key.startswith('sample-') else max(3.0, r / 2))
            if good:
                ok += 1; errs.append(e)
            elif first_bad is None:
                first_bad = i
        row['methods'][m] = {'success': ok / max(1, len(scored)), 'rms': float(np.sqrt(np.mean(np.square(errs)))) if errs else None,
                             'jitter': jitter(run['pts']), 'ms': run['msPerFrame'], 'firstBad': first_bad}
    summary[key] = row
json.dump(summary, open(H + '/summary.json', 'w'), indent=1)

methods = ['ncc', 'ncc-update', 'colour', 'motion', 'hybrid', 'v2', 'v2-gray', 'csrt', 'kcf', 'mil', 'nanotrack', 'vittrack']
print('success (fraction of scored frames on target); samples: within 5 px of truth; real: within r/2 of consensus')
print(f"{'track':46}{'n':>5}" + ''.join(f'{m[:8]:>9}' for m in methods))
for key, row in summary.items():
    print(f"{key[:46]:46}{row['scored']:5d}" + ''.join(f"{row['methods'][m]['success']:9.0%}" if m in row['methods'] else f"{'-':>9}" for m in methods))
for grp, pref in [('samples', 'sample-'), ('morpheus', 'morpheus-'), ('physclips', 'physclips-')]:
    keys = [k for k in summary if k.startswith(pref) and summary[k]['scored'] >= 10]
    print(f"{'MEAN ' + grp + f' ({len(keys)} tracks)':51}" + ''.join(f"{np.mean([summary[k]['methods'][m]['success'] for k in keys if m in summary[k]['methods']]):9.0%}" for m in methods))
print('\nsamples: RMS error (px) of on-target marks against exact truth')
for key, row in summary.items():
    if key.startswith('sample-'):
        print(f"{key[:46]:51}" + ''.join(f"{row['methods'][m]['rms']:9.2f}" if m in row['methods'] and row['methods'][m]['rms'] is not None else f"{'-':>9}" for m in methods))
print('\njitter (px, RMS from a local 7-frame quadratic) median over tracks where success >= 90%')
print(f"{'':51}" + ''.join(f"{np.nanmedian([summary[k]['methods'][m]['jitter'] for k in summary if m in summary[k]['methods'] and summary[k]['methods'][m]['success'] >= 0.9] or [np.nan]):9.2f}" for m in methods))
