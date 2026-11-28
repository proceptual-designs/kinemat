import json, math, glob, os, sys
H = os.path.dirname(os.path.abspath(__file__))
SC = 'C:/dev/kinemat/public/sample-clips/'
rows = []
for f in sorted(glob.glob(H + '/' + (sys.argv[1] if len(sys.argv) > 1 else 'results') + '/sample-*.json')):
    d = json.load(open(f))
    name = d['clip'][7:]
    t = json.load(open(SC + name + '.json'))
    truth = t['positions'] if d['track'] == 'a' else t['positions2']
    W, Hh = t['width'], t['height']
    inview = [i for i, p in enumerate(truth) if p and -0 <= p[0] <= W and 0 <= p[1] <= Hh]
    for m, run in d['runs'].items():
        errs, lost = [], None
        for i in inview:
            p = run['pts'][i]
            if p is None:
                continue
            e = math.hypot(p[0] - truth[i][0], p[1] - truth[i][1])
            errs.append(e)
            if e > 5 and lost is None:
                lost = i
        good = [e for e in errs if e <= 5]
        rows.append((name + ':' + d['track'], m, len(inview), len(good) / len(inview),
                     math.sqrt(sum(e * e for e in good) / max(1, len(good))), max(errs) if errs else float('nan'), lost, run['msPerFrame']))
print(f"{'clip':28}{'method':12}{'frames':>7}{'ok<=5px':>9}{'rms(ok)':>9}{'max':>9}{'1st bad':>8}{'ms':>6}")
for r in rows:
    print(f"{r[0]:28}{r[1]:12}{r[2]:7d}{r[3]:9.0%}{r[4]:9.2f}{r[5]:9.1f}{str(r[6]):>8}{r[7]:6.2f}")
