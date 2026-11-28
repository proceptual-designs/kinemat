"""Run OpenCV's trackers (classical CSRT, KCF, MIL; learned NanoTrack v2, VitTrack) from the same snapped starts
as run.mjs (read from results/<id>.json). Writes results_cv/<id>.json in the same format."""
import json, glob, os, subprocess, sys, time
import numpy as np
import cv2

H = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.join(H, '..', 'models')
os.makedirs(H + '/results_cv', exist_ok=True)
clips = {c['id']: c for c in json.load(open(H + '/clips.json'))}
flt = sys.argv[1] if len(sys.argv) > 1 else ''
cv2.setNumThreads(1)  # the app could only use one thread (no WASM threads)


def nano():
    p = cv2.TrackerNano_Params()
    p.backbone = os.path.join(MOD, 'nanotrack_backbone_sim.onnx'); p.neckhead = os.path.join(MOD, 'nanotrack_head_sim.onnx')
    return cv2.TrackerNano_create(p)


def vit():
    p = cv2.TrackerVit_Params(); p.net = os.path.join(MOD, 'object_tracking_vittrack_2023sep.onnx')
    return cv2.TrackerVit_create(p)


MAKERS = {'csrt': cv2.TrackerCSRT_create, 'kcf': cv2.TrackerKCF_create, 'mil': cv2.TrackerMIL_create, 'nanotrack': nano, 'vittrack': vit}


def frames(file, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
    n = w * h * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)


for f in sorted(glob.glob(H + '/results/*.json')):
    d = json.load(open(f))
    if flt not in d['clip']:
        continue
    c = clips[d['clip']]
    w, h, n = d['w'], d['h'], d['frames']
    x, y, r = d['start']['x'], d['start']['y'], d['r']
    half = max(4.0, 1.2 * r)
    box = (int(round(x - half)), int(round(y - half)), int(round(2 * half)), int(round(2 * half)))
    runs = {k: {'t': mk(), 'pts': [None] * n, 'scores': [None] * n, 'ms': 0.0, 'steps': 0, 'lost': 0, 'ended': False} for k, mk in MAKERS.items()}
    for i, fr in enumerate(frames(c['file'], w, h)):
        if i < d['from']:
            continue
        for k, run in runs.items():
            if i == d['from']:
                a = time.perf_counter(); run['t'].init(fr, box); run['initMs'] = (time.perf_counter() - a) * 1000
                run['pts'][i] = [x, y]; run['scores'][i] = 1
                continue
            if run['ended']:
                continue
            a = time.perf_counter()
            ok, b = run['t'].update(fr)
            run['ms'] += (time.perf_counter() - a) * 1000; run['steps'] += 1
            score = run['t'].getTrackingScore() if k in ('nanotrack', 'vittrack') else None
            cx, cy = b[0] + b[2] / 2, b[1] + b[3] / 2
            inside = -r < cx < w + r and -r < cy < h + r
            if ok and inside:
                run['pts'][i] = [cx, cy]; run['scores'][i] = score; run['lost'] = 0
            else:
                run['lost'] += 1
                if not inside or run['lost'] > 15:
                    run['ended'] = True
    out = {k: v for k, v in d.items() if k != 'runs'}
    out['runs'] = {k: {'pts': v['pts'], 'scores': v['scores'], 'msPerFrame': round(v['ms'] / max(1, v['steps']), 2),
                       'initMs': round(v.get('initMs', 0), 1)} for k, v in runs.items()}
    json.dump(out, open(f"{H}/results_cv/{d['clip']}__{d['track']}.json", 'w'))
    print(d['clip'], d['track'], '  '.join(f"{k}:{sum(1 for p in v['pts'] if p)}pts {out['runs'][k]['msPerFrame']}ms" for k, v in runs.items()), flush=True)
