<script lang="ts">
  /** The workspace: header with save status, the six-step stepper, the video, and the current
   *  step's panel. The project autosaves about half a second after each change and at once when
   *  the tab is hidden or closed (FR-PRJ-02). Undo and redo (FR-PRJ-03, UX-06) cover the clip,
   *  stick, axes and marks; Z undoes and Shift+Z redoes (UX-07). */
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import AppMenu from '../components/AppMenu.svelte';
  import AxesOverlay from '../components/AxesOverlay.svelte';
  import FrameBar from '../components/FrameBar.svelte';
  import ScaleOverlay from '../components/ScaleOverlay.svelte';
  import Stepper, { type StepId } from '../components/Stepper.svelte';
  import TrackOverlay from '../components/TrackOverlay.svelte';
  import VideoCanvas, { type LoupeRequest } from '../components/VideoCanvas.svelte';
  import { defaultCalibration, worldFrame } from '../lib/analysis/calibration';
  import { graphInUnit } from '../lib/analysis/graphView';
  import { asEstimator, type Estimator } from '../lib/analysis/columns';
  import { graphXs } from '../lib/analysis/graphModel';
  import type { Library } from '../lib/app/library.svelte';
  import { formatBytes, t } from '../lib/i18n';
  import { frameTime, normaliseClip } from '../lib/project/clip';
  import { History } from '../lib/project/history';
  import type { Axes, Calibration, Fit, Graph, Point, Project, Track } from '../lib/project/schema';
  import { stepsDone } from '../lib/project/progress';
  import { dropCheck, fillGaps, gapFrames, getMark, lastStep, markedSteps, mergeChecks, nearestStep, newTrack, removeMark, runChecks, setMark, trackStyle, withChecks } from '../lib/project/tracks';
  import { clipFrames } from '../lib/project/clip';
  import { autotrack, type RunResult } from '../lib/tracking/run';
  import { frameReader } from '../lib/tracking/frames';
  import { runSummary } from '../lib/tracking/summary';
  import { hiddenHints, hideHint, storedShowAutotrack } from '../lib/app/settings';
  import { centreObject, estimateRadius, fittedRadius, keepsRoundSize, templateHalf, type RoundSize } from '../lib/tracking/autotrack';
  import { diag } from '../lib/app/diag.svelte';
  import { createAutosaver } from '../lib/storage/autosave';
  import { clearRescue, takeRescue, writeRescue } from '../lib/storage/rescue';
  import { routeHref } from '../lib/ui/route';
  import { NO_ZOOM, type View } from '../lib/ui/view';
  import { alignToTimes } from '../lib/video/align';
  import { uprightSize } from '../lib/video/codecs';
  import { openVideo } from '../lib/video/open';
  import type { FrameSource } from '../lib/video/types';
  import AnalyseStep from '../steps/AnalyseStep.svelte';
  import AxesStep from '../steps/AxesStep.svelte';
  import ExportStep from '../steps/ExportStep.svelte';
  import ClipStep from '../steps/ClipStep.svelte';
  import ScaleStep from '../steps/ScaleStep.svelte';
  import TrackStep from '../steps/TrackStep.svelte';

  let {
    library,
    id,
    toast,
    dismissToast = () => {},
  }: {
    library: Library;
    id: string;
    toast: (text: string, undo?: () => void | Promise<void>) => void;
    /** Close the current notice if it offers Undo (other notices stay). */
    dismissToast?: () => void;
  } = $props();

  const record = $derived(library.find(id));
  let project = $state<Project | null>(null);
  // Raw, not deep: the source and its frame times never need to be reactive proxies.
  let source = $state.raw<FrameSource | null>(null);
  let openError = $state('');
  /** The project's video is not on this device (an analysis-only file): ask for it (AT-05). */
  let missingVideo = $state(false);
  let attachState = $state<'' | 'checking' | 'mismatch'>('');
  let attachError = $state('');
  /** The video is stored on this device and readable (whole-project export needs it). */
  let videoAvailable = $state(false);
  let index = $state(0);
  let playing = $state(false);
  let step = $state<StepId>('clip');
  let saveState = $state<'saved' | 'saving' | 'failed'>('saved');
  let clipStep: ClipStep | undefined = $state();
  let frameBar: FrameBar | undefined = $state();
  let videoCanvas: VideoCanvas | undefined = $state();
  const reveal = (p: Point) => videoCanvas?.reveal(p);
  let speed = $state(0.5); // playback speed, shared by every step's frame buttons
  let snap = $state(false); // snap the axis angle to 5 degrees on request (FR-CAL-02); a working setting, not saved
  let axesVisited = $state(false);
  $effect(() => {
    if (step === 'axes') axesVisited = true;
  });
  /** Length and unit typed before the stick has been placed: kept here, not saved, so an untouched
   *  draft stick is never taken as the calibration (hard rule 7). */
  let draft = $state<Calibration | null>(null);
  // Track step working state (not saved): selected track, auto-advance, keyboard cursor, loupe.
  let selected = $state<string | null>(null);
  let autoAdvance = $state(true);
  let cursor = $state<Point>([0, 0]);
  let loupe = $state<LoupeRequest | null>(null);
  // Zoom and pan persist across steps (FR-CLP-06) for this visit.
  let view = $state<View>(NO_ZOOM);
  let hand = $state(false);
  // Analyse: velocity and acceleration estimator (FR-ANL-03), saved on the project's graph.
  let estimator = $state<Estimator>('central3');
  let started = false;
  let destroyed = false;

  const saver = createAutosaver<Project>((p, info) => library.saveProject(p, { quiet: info.retry }), {
    onSaved: () => {
      saveState = saver.pending ? 'saving' : 'saved';
      if (!saver.pending) clearRescue(id); // IndexedDB has everything now
    },
    onError: () => (saveState = 'failed'),
  });

  /** One frame table for counting, limits and timing: the source is aligned to the stored exact
   *  times when there are some, so its ptsUs are those times. */
  const ptsUs = $derived(source?.ptsUs ?? project?.media.ptsUs ?? []);

  $effect(() => {
    if (library.status === 'ready' && !record) location.hash = routeHref({ name: 'home' });
  });

  $effect(() => {
    if (started || library.status !== 'ready' || !record) return;
    started = true;
    // A rescue copy the library could not save yet (storage full) is newer: work from it.
    const rescued = takeRescue(id, record.project);
    const p = rescued ?? ($state.snapshot(record.project) as Project);
    // A saved zoom or fit range in an older length unit (a 0.2.0 file kept metres) is dropped.
    const unit = worldFrame(p.axes, p.calibration).unit;
    p.graphs = p.graphs.map((g) => graphInUnit(g, unit));
    project = p;
    estimator = asEstimator(project.graphs[0]?.estimator);
    if (rescued) changed();
    void openSource();
  });

  async function openSource() {
    if (!project) return;
    missingVideo = false;
    videoAvailable = false;
    try {
      if (library.mediaProblem) {
        openError = library.mediaProblem; // video storage cannot open here: say so, do not ask for a file
        return;
      }
      if (!(await library.hasMedia(project.media.sha256))) {
        missingVideo = true;
        return;
      }
      missingVideo = false;
      videoAvailable = true;
      diag.openedAt = performance.now(); // NFR-PERF-05: from here to the first frame painted
      const file = await library.mediaFile(project.media.sha256);
      const opened = await openVideo(file);
      if (destroyed) {
        opened.close(); // left before the video finished opening
        return;
      }
      diag.decoder = opened.decoder ?? 'element';
      const stored = project.media.ptsUs;
      let dirty = false;
      if (stored.length === 0 && !opened.approximateTiming) {
        // Store exact frame times the first time (DM-02); approximate ones are never stored as if exact.
        const old = project.media;
        project.media = { ...project.media, ptsUs: [...opened.ptsUs], width: opened.width, height: opened.height, rotation: opened.rotation };
        // The default origin was put at the centre of the size the probe saw; move it to the centre
        // of the upright frame, which is what overlays and marks use.
        const [ox, oy] = project.axes.origin;
        if (project.axes.angleDeg === 0 && ox === old.width / 2 && oy === old.height / 2) {
          const up = uprightSize(opened.width, opened.height, opened.rotation);
          project.axes = { ...project.axes, origin: [up.width / 2, up.height / 2] };
        }
        dirty = true;
      }
      // Exact stored times rule, even if this browser opened the video through the fallback.
      const s = alignToTimes(opened, project.media.ptsUs);
      source = s;
      const n = s.ptsUs.length;
      const before = JSON.stringify(project.clip);
      const clip = project.clip.end === 0 ? { ...project.clip, start: 0, end: n - 1 } : project.clip;
      project.clip = normaliseClip(clip, n);
      dirty ||= JSON.stringify(project.clip) !== before;
      index = project.clip.start;
      const u = uprightSize(s.width, s.height, s.rotation);
      cursor = [u.width / 2, u.height / 2];
      // Only save when something changed: just looking at a project must not mark it as edited.
      if (dirty) changed();
    } catch (err) {
      diag.openedAt = 0;
      openError = err instanceof Error ? err.message : String(err);
    }
  }

  async function attach(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !project) return;
    attachState = 'checking';
    attachError = '';
    try {
      const r = await library.attachMedia(project.id, file);
      attachState = r === 'ok' ? '' : 'mismatch';
      if (r === 'ok') await openSource();
    } catch (err) {
      attachState = '';
      if (!library.storageFull) attachError = t('attach.failed', { detail: err instanceof Error ? err.message : String(err) });
    }
  }

  /** `content` false: only bookkeeping changed (the Export tick), so `modified` stays as it was. */
  function changed(content = true) {
    if (!project) return;
    saveState = 'saving';
    if (content) project.modified = new Date().toISOString(); // when this content was made (see rescue.ts)
    saver.change($state.snapshot(project) as Project);
  }

  // Undo and redo. Each entry is the editable state before a change; one drag is one entry.
  /** With the autotracker's sizes at the time (for the session, not saved in the project), so that
   *  undoing a mis-tap also takes back the size of what it landed on. Undefined while a tap is still
   *  being centred: coming back to that state, the size is estimated from the mark. */
  type Editable = Pick<Project, 'clip' | 'calibration' | 'axes' | 'tracks'> & { sizes: Record<string, { r: number; round: RoundSize | undefined } | undefined> };
  const history = new History<Editable>();
  let historyTick = $state(0); // History is a plain object: bump this so the buttons update
  let editSeq = 0; // a toast's Undo only applies if nothing was edited since
  const canUndo = $derived(historyTick >= 0 && history.canUndo);
  const canRedo = $derived(historyTick >= 0 && history.canRedo);
  const undoLabel = $derived(historyTick >= 0 ? history.undoLabel : null);
  const redoLabel = $derived(historyTick >= 0 ? history.redoLabel : null);

  function editable(): Editable {
    const p = project!;
    const sizes: Editable['sizes'] = {};
    for (const { id } of p.tracks) {
      const r = trackerR[id];
      sizes[id] = r === undefined || centring.has(id) ? undefined : { r, round: sizedRound.get(id) };
    }
    return $state.snapshot({ clip: p.clip, calibration: p.calibration, axes: p.axes, tracks: p.tracks, sizes }) as Editable;
  }
  const historyRecord = (e: Editable, label: string) => history.record(e, label);
  function edit(label: string, mutate: () => void, key?: string) {
    if (!project) return;
    history.record(editable(), label, { key });
    mutate();
    rebaseGraph();
    historyTick++;
    editSeq++;
    changed();
  }
  function restore(e: Editable) {
    const p = project!;
    const before = { clip: p.clip, calibration: p.calibration, axes: p.axes };
    // Undoing the first stick placement brings back the typed length as the draft.
    if (!e.calibration && p.calibration) draft = { ...defaultCalibration(up.width, up.height), length: { ...p.calibration.length } };
    p.clip = e.clip;
    if (e.calibration) p.calibration = e.calibration;
    else delete p.calibration;
    p.axes = e.axes;
    p.tracks = e.tracks;
    // A size the student chose stays; one with none is estimated again from its mark (an effect).
    const radii = { ...trackerR };
    for (const { id } of e.tracks) {
      if (sizeChosen.has(id)) continue;
      const was = e.sizes[id];
      if (was) radii[id] = was.r;
      else delete radii[id];
      if (was?.round) sizedRound.set(id, was.round);
      else sizedRound.delete(id);
    }
    trackerR = radii;
    index = Math.max(0, Math.min(ptsUs.length - 1, index));
    // Undo and redo can change the time base, scale or axes too: then re-base the fit range and the
    // zoom; a mark undone or redone keeps them (the mark-edit rule).
    lastEditMovedAxis = JSON.stringify([before.clip, before.calibration, before.axes]) !== JSON.stringify([e.clip, e.calibration, e.axes]);
    try {
      rebaseGraph();
    } finally {
      lastEditMovedAxis = false;
    }
    historyTick++;
    editSeq++;
    changed();
  }
  // Undo and redo are not offered on Export: an Undo notice from an earlier step closes there.
  $effect(() => {
    if (step === 'export') dismissToast();
  });

  function undo() {
    if (!project || step === 'export' || !history.canUndo) return;
    stopAuto();
    const now = editable(); // before dropCentring: a size still being found is not kept
    dropCentring();
    const r = history.undo(now);
    if (!r) return;
    restore(forgetChanged(r.state));
    toast(t('history.undid', { what: r.label }));
  }
  function redo() {
    if (!project || step === 'export' || !history.canRedo) return;
    stopAuto();
    const now = editable();
    dropCentring();
    const r = history.redo(now);
    if (!r) return;
    restore(forgetChanged(r.state));
    toast(t('history.redid', { what: r.label }));
  }
  /** Undo from a toast, but only if that change is still the latest. */
  function undoIfLatest() {
    const seq = editSeq;
    return () => {
      if (editSeq === seq) undo();
    };
  }

  function onKeys(e: KeyboardEvent) {
    if (e.altKey || e.defaultPrevented || step === 'export') return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    if (el?.closest?.('dialog')) return; // never change the project behind an open sheet
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) undo();
    else if ((k === 'z' && e.shiftKey) || (mod && k === 'y')) redo();
    else return;
    e.preventDefault();
  }
  addEventListener('keydown', onKeys);

  /** Hidden or closing: write the rescue copy synchronously first, because an IndexedDB write
   *  started now may not finish before the page goes (NFR-REL-01, AT-07). */
  const flush = () => {
    if (saver.pending && project) writeRescue($state.snapshot(project) as Project);
    void saver.flush();
  };
  const onVisibility = () => document.visibilityState === 'hidden' && flush();
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibility);
  onDestroy(() => {
    destroyed = true;
    stopAuto();
    diag.openedAt = 0;
    removeEventListener('pagehide', flush);
    removeEventListener('keydown', onKeys);
    document.removeEventListener('visibilitychange', onVisibility);
    flush();
    saver.dispose();
    source?.close();
  });

  const valueText = $derived(
    project ? `${t('video.frame', { n: index })}, ${t('video.time', { t: frameTime(ptsUs, project.clip, index).toFixed(3) })}` : '',
  );
  /** Overlays, calibration and marks all use upright image pixels. */
  const up = $derived(source ? uprightSize(source.width, source.height, source.rotation) : { width: 1, height: 1 });
  /** The stick shown before the student sets one; it is saved only once they change it. */
  const cal = $derived(project?.calibration ?? draft ?? defaultCalibration(up.width, up.height));
  /** A stick end was placed: from now on the stick is the calibration. */
  const placeStick = (c: Calibration) =>
    editAxis(
      t('edit.stick'),
      () => {
        project!.calibration = c;
        draft = null;
      },
      'stick',
    );
  /** Length or unit changed: saved once the stick has been placed, otherwise kept as a draft. */
  const setLength = (c: Calibration) => {
    if (project!.calibration) editAxis(t('edit.length'), () => (project!.calibration = c));
    else draft = c;
  };
  const setAxes = (a: Axes) => editAxis(t('edit.axes'), () => (project!.axes = a), 'axes');
  const setClip = (c: Project['clip']) => editAxis(t('edit.clip'), () => (project!.clip = c), 'clip');
  /** An edit that changes what graph values mean (time base, scale, axes). */
  function editAxis(label: string, mutate: () => void, key?: string) {
    lastEditMovedAxis = true;
    try {
      edit(label, mutate, key);
    } finally {
      lastEditMovedAxis = false;
    }
  }

  // Track step (FR-TRK-*).
  const clip = $derived(project?.clip ?? { start: 0, end: 0, step: 1, fps: null, t0Step: 0 });
  const lastStepFrame = $derived(lastStep(clip));
  const tracking = $derived(step === 'track');
  const selTrack = $derived(project?.tracks.find((tr) => tr.id === selected) ?? null);
  $effect(() => {
    // Keep a valid selection: the first track when none (or a deleted one) is selected.
    if (project && !selTrack && project.tracks.length) selected = project.tracks[0]!.id;
  });
  $effect(() => {
    // Marks go on clip steps: in Track, the playhead rests on the nearest step.
    if (tracking && !playing && project) {
      const s = nearestStep(project.clip, index);
      if (s !== index) index = s;
    }
  });
  $effect(() => {
    // The keyboard cursor starts where the object was on the previous step.
    if (!tracking || !selTrack) return;
    const prev = getMark(selTrack, index - clip.step);
    if (prev) cursor = prev;
  });
  $effect(() => {
    if (!tracking || hand) loupe = null;
  });

  function updateTrack(id: string, f: (tr: Track) => Track) {
    project!.tracks = project!.tracks.map((tr) => (tr.id === id ? f(tr) : tr));
  }
  function addTrack(): string | null {
    const tr = newTrack(project!.tracks, crypto.randomUUID(), t('track.defaultName', { n: project!.tracks.length + 1 }));
    if (!tr) {
      toast(t('track.full'));
      return null;
    }
    edit(t('edit.addTrack', { name: tr.name }), () => (project!.tracks = [...project!.tracks, tr]));
    showOnGraph(tr.id);
    selected = tr.id;
    return tr.id;
  }
  /** Mark the object at `p` (image pixels). With the autotracker: `r`, the radius of a circle drawn
   *  round the object, sets the tracker's size. */
  function place(p: Point, r?: number): boolean {
    if (!project) return false;
    // A tap during playback marks the step showing, not an in-between frame.
    if (playing) frameBar?.togglePlay();
    const f = nearestStep(project.clip, index);
    index = f;
    // The first tap makes the first track; both are one undo step.
    let id = selTrack?.id ?? null;
    const fresh = id ? null : newTrack(project.tracks, crypto.randomUUID(), t('track.defaultName', { n: project.tracks.length + 1 }));
    if (!id && !fresh) {
      toast(t('track.full'));
      return false;
    }
    id ??= fresh!.id;
    autoMarks.get(id)?.delete(f); // placed by hand now
    // Its check flag goes inside the edit, so an undo brings it back with the mark.
    edit(t('edit.mark', { n: f }), () => {
      if (fresh) project!.tracks = [...project!.tracks, fresh];
      updateTrack(id, (tr) => dropCheck(setMark(tr, f, p), f));
    });
    if (fresh) showOnGraph(fresh.id);
    selected = id;
    cursor = p;
    // Placing the tracker: stay on this frame, ready for Step or All.
    if (trackerOn) {
      if (r !== undefined) {
        trackerR = { ...trackerR, [id]: Math.min(80, Math.max(3, Math.round(r))) };
        sizeChosen.add(id);
        // A drawn circle is never moved: the centring of an earlier tap is dropped.
        centrings.delete(id);
        centring.delete(id);
      } else centreTracker(id, f, p);
      return true;
    }
    if (autoAdvance && f + clip.step <= lastStepFrame) index = f + clip.step; // FR-TRK-02
    return true;
  }
  /** A tap that places the tracker on a round object (a ball, a bob) moves it to the object's centre
   *  (FR-TRK-09): a tap is never exactly on the centre, and a template off the centre holds more
   *  background and can slip to a look-alike. Its own undo step, so Undo puts the mark back where it
   *  was tapped (the tracker size it set stays: it fits the object). Only while the tracker is still
   *  being placed: this is the track's latest placement, the mark is the tapped one and Autotrack is on
   *  (a run waits for it to start, and it waits for a run the tap stopped). Unless the student has
   *  chosen a size for this track, the same frame read sets the tracker size from the object (in
   *  place of the size effect's own read). */
  function centreTracker(id: string, f: number, p: Point) {
    const src = source;
    if (!src) return;
    centring.add(id);
    // After the tapped mark is painted: the frame read and centreObject take a while on a low-end
    // device, and the tap itself must show at once (NFR-PERF-02).
    const done = new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)))
      .then(() => frameReader(src)(f))
      .then(async (fr) => {
        // A tap that corrects a run still going stops it, but only once the frame it is reading has come.
        while (auto) await runEnded;
        if (centrings.get(id) !== done) return; // placed again since (a tap, or a drawn circle)
        const now = project?.tracks.find((x) => x.id === id);
        const m = now && getMark(now, f);
        if (destroyed || !trackerOn || step !== 'track' || !m || m[0] !== p[0] || m[1] !== p[1]) return;
        const c = centreObject(fr, p);
        const moved = !!c && Math.hypot(c.at[0] - p[0], c.at[1] - p[1]) >= 0.5; // else already on the centre
        // A size the student chose meanwhile (slider or box corner) stays. So does one found from a
        // round object when this tap finds none but is still on that object (tapping a faint ball
        // again where a run lost it must not shrink the box); else it is estimated again.
        const round = sizedRound.get(id);
        const keep = !c && keepsRoundSize(round, f, p, round && getMark(now, round.frame));
        if (c) sizedRound.set(id, { frame: f, at: c.at, r: c.r });
        else if (!keep) sizedRound.delete(id);
        if (!sizeChosen.has(id) && !keep) trackerR = { ...trackerR, [id]: Math.min(80, Math.max(3, Math.round(c ? c.r : estimateRadius(fr, p)))) };
        centring.delete(id); // sized: undoing the centring keeps that size
        if (!moved) return;
        edit(t('edit.centreMark', { n: f }), () => updateTrack(id, (tr) => dropCheck(setMark(tr, f, c!.at), f)));
        if (selected === id) cursor = c!.at;
        toast(t('auto.centred'), undoIfLatest());
      })
      .catch(() => undefined) // left where it was tapped; the tracker estimates its size when it starts
      .finally(() => {
        // Only the latest tap's centring ends it: an earlier one ending first would let the size
        // effect estimate a size the latest one then replaces.
        if (centrings.get(id) !== done) return;
        centrings.delete(id);
        centring.delete(id);
      });
    centrings.set(id, done);
  }
  const moveMark = (p: Point) => {
    const id = selTrack?.id;
    const f = index;
    if (id) autoMarks.get(id)?.delete(f);
    if (id) edit(t('edit.moveMark', { n: f }), () => updateTrack(id, (tr) => dropCheck(setMark(tr, f, p), f)), `mark:${id}:${f}`);
  };
  function deleteMark(id = selTrack?.id, f = index) {
    if (!id) return;
    autoMarks.get(id)?.delete(f);
    edit(t('edit.deleteMark', { n: f }), () => updateTrack(id, (tr) => dropCheck(removeMark(tr, f), f)));
    toast(t('toast.markDeleted', { n: f }), undoIfLatest());
  }
  function deleteTrack() {
    const tr = selTrack;
    if (!tr) return;
    edit(t('edit.deleteTrack', { name: tr.name }), () => (project!.tracks = project!.tracks.filter((x) => x.id !== tr.id)));
    selected = null;
    toast(t('toast.trackDeleted', { name: tr.name }), undoIfLatest());
  }
  function fill() {
    const tr = selTrack;
    if (!tr) return;
    const r = fillGaps(tr, clip, ptsUs);
    edit(t('edit.fill'), () => updateTrack(tr.id, () => r.track));
    toast(r.added === 1 ? t('toast.filledOne') : t('toast.filled', { n: r.added }), undoIfLatest());
  }
  function rename(name: string) {
    const tr = selTrack;
    if (tr) edit(t('edit.rename'), () => updateTrack(tr.id, (x) => ({ ...x, name })));
  }
  function setLook(look: { colour?: string; shape?: string }) {
    const tr = selTrack;
    if (tr) edit(t('edit.look'), () => updateTrack(tr.id, (x) => ({ ...x, ...look })));
  }
  function renameTrack(id: string, name: string) {
    const tr = project?.tracks.find((x) => x.id === id);
    if (tr && name !== tr.name) edit(t('edit.rename'), () => updateTrack(id, (x) => ({ ...x, name })));
  }
  function setCentre(on: boolean) {
    const tr = selTrack;
    if (tr) edit(t('edit.centre'), () => updateTrack(tr.id, (x) => ({ ...x, centre: on })));
  }
  function setOverlay(key: keyof Track['overlays'], on: boolean) {
    const tr = selTrack;
    if (tr) edit(t('edit.overlay'), () => updateTrack(tr.id, (x) => ({ ...x, overlays: { ...x.overlays, [key]: on } })));
  }

  // Autotrack (FR-TRK-09): from the selected track's mark on this step, forward through the clip.
  // The whole run is one undo step. Which marks a run placed is known for this session only (not
  // saved): a later run may replace a run's marks but stops at the student's own (and at every mark
  // after a reload). The marks to check are saved with the track, so they survive a reload.
  /** Settles when the current run has ended and said how it went. */
  let runEnded: Promise<void> = Promise.resolve();
  let auto = $state<{ stop: boolean; frame: number; marked: number } | null>(null);
  const autoMarks = new Map<string, Set<number>>();
  /** Marks to check, by track: found again after losing the object, or a sudden drop in match
   *  quality. Saved with the track (`check`). */
  const toCheck = $derived<Record<string, number[]>>(Object.fromEntries((project?.tracks ?? []).map((tr) => [tr.id, tr.check ?? []])));
  /** Set a track's marks to check: saved (and stamped, so a rescue copy keeps it), but not an undo
   *  step of its own (like a run's flags). */
  function setChecks(id: string, list: number[]) {
    const old = toCheck[id] ?? [];
    if (old.length === list.length && old.every((f, i) => f === list[i])) return;
    updateTrack(id, (tr) => withChecks(tr, list));
    changed();
  }
  const checkList = $derived.by(() => {
    if (!selTrack) return [];
    const tr = selTrack;
    return (toCheck[tr.id] ?? []).filter((f) => getMark(tr, f) !== undefined);
  });
  const nextCheck = $derived(checkList.find((f) => f > index) ?? checkList[0]);
  function checked(id: string, f: number) {
    if (toCheck[id]?.includes(f)) setChecks(id, toCheck[id]!.filter((x) => x !== f));
  }
  /** The mark to check being looked at: its flag goes once the student moves on (or edits it). */
  let checking: { id: string; f: number } | null = null;
  function goToCheck() {
    const f = nextCheck;
    if (f === undefined || !selTrack) return;
    // Checking a mark is hand work: by hand, a drag moves the mark (in Autotrack it draws a circle).
    trackMode = 'hand';
    if (checking) checked(checking.id, checking.f);
    checking = { id: selTrack.id, f };
    index = f;
  }
  $effect(() => {
    if (checking && (index !== checking.f || step !== 'track')) {
      checked(checking.id, checking.f);
      checking = null;
    }
  });
  /** Before an undo or redo restores `next`: marks it changes are no longer a run's (a later run
   *  stops at them) and take their check flags from `next`; marks it leaves alone keep both as
   *  they are now (a flag the student has already checked does not come back). */
  function forgetChanged(next: Editable): Editable {
    const tracks = [...next.tracks];
    for (const tr of project!.tracks) {
      const after = next.tracks.find((x) => x.id === tr.id);
      const same = (f: number) => {
        const a = getMark(tr, f);
        const b = after && getMark(after, f);
        return !!a && !!b && a[0] === b[0] && a[1] === b[1];
      };
      const mine = autoMarks.get(tr.id);
      if (mine) for (const f of [...mine]) if (!same(f)) mine.delete(f);
      if (!after) continue;
      tracks[tracks.indexOf(after)] = withChecks(after, mergeChecks(tr.check ?? [], after.check ?? [], same));
    }
    return { ...next, tracks };
  }
  function stopAuto() {
    if (auto) auto.stop = true;
    waiting = null;
  }
  /** Undo and redo: a tap still being centred is not centred, even if the mark they bring back is on
   *  the same spot. */
  function dropCentring() {
    centrings.clear();
    centring.clear();
  }
  /** Step or All pressed while the tracker is still being centred: the run waiting to start. Undo,
   *  redo and Stop cancel it. */
  let waiting: object | null = null;
  let autoTrackId: string | null = null;
  /**
   * Autotrack, Step and All (FR-TRK-09, Simon): Autotrack places the tracker, a mark on this frame
   * (a tap there does not move on) with the box the tracker matches drawn around it, sized by the
   * student. Step then tracks one step forward and moves there; All goes forward to the end of the
   * clip and back to its start.
   */
  /** How a tap on the video works on the Track step (FR-TRK-09): marking by hand, or placing the
   *  autotracker (a tap does not move on; a drag circles the object). Kept for the session, also
   *  after a run, so the student can set a new start and carry on. Settings can hide the
   *  autotracker: then it is always by hand. */
  const autoAllowed = storedShowAutotrack();
  let trackMode = $state<'hand' | 'auto'>('hand');
  const trackerOn = $derived(autoAllowed && trackMode === 'auto');
  /** Tracker radius per track for this session: estimated when first placed, then the student's. */
  let trackerR = $state<Record<string, number>>({});
  /** Tracks whose tracker size the student chose (slider, box corner or a circle drawn round the
   *  object): placing the tracker again keeps it. */
  const sizeChosen = new Set<string>();
  /** The round object each track's tracker size came from: a later tap on it that finds none keeps it. */
  const sizedRound = new Map<string, RoundSize>();
  /** Tracks whose tracker placement is being centred (`centreTracker` sizes it too). Reactive, so
   *  the size effect below runs again if the centring ends without setting a size. */
  const centring = new SvelteSet<string>();
  /** The latest centring of each track, which Step and All wait for, so that a run starts from the
   *  centred mark and its size. */
  const centrings = new Map<string, Promise<void>>();
  const trackerMark = $derived(trackerOn && step === 'track' && selTrack && project ? (getMark(selTrack, nearestStep(project.clip, index)) ?? null) : null);
  const trackerSize = $derived(selTrack ? trackerR[selTrack.id] : undefined);
  /** The box the tracker will match, as the tracker clamps it near the frame edge. */
  const tracker = $derived(trackerMark && trackerSize ? { at: trackerMark, half: templateHalf(fittedRadius(up.width, up.height, trackerMark, trackerSize)) } : null);
  /** The box is smaller than the chosen size, because it must fit in the frame near the edge. */
  const trackerClamped = $derived(!!tracker && !!trackerSize && tracker.half < templateHalf(trackerSize));
  // A tracker placed on a track with no size yet: estimate the object's size from the frame.
  $effect(() => {
    const id = selTrack?.id;
    const at = trackerMark;
    const f = project ? nearestStep(project.clip, index) : index;
    if (!id || !at || trackerSize || !source || centring.has(id)) return;
    frameReader(source)(f)
      .then((fr) => {
        // Not if the mark has changed since (undo, another tap): then its own estimate is on its way.
        if (trackerR[id] || centring.has(id) || trackerMark?.[0] !== at[0] || trackerMark?.[1] !== at[1]) return;
        trackerR = { ...trackerR, [id]: Math.max(3, Math.round(estimateRadius(fr, at))) };
      })
      .catch(() => undefined); // no estimate: the tracker estimates when it starts
  });
  function setTrackerSize(r: number) {
    if (selTrack) sizeChosen.add(selTrack.id);
    if (selTrack) trackerR = { ...trackerR, [selTrack.id]: r };
  }
  /** From the box's corner handle: a half side in image pixels, as the Tracker size slider's radius
   *  (the inverse of templateHalf, within the slider's 3 to 80). */
  const resizeTracker = (half: number) => {
    // Near the edge the box is drawn smaller than the chosen size (it must fit in the frame) and
    // cannot grow; the chosen size is kept for when the object is further in.
    if (tracker && trackerClamped && half >= tracker.half) return;
    setTrackerSize(Math.min(80, Math.max(3, Math.round(half / 1.25))));
  };
  $effect(() => {
    // Leaving Track, choosing another track, or playing the video stops a run.
    if (auto && (step !== 'track' || selected !== autoTrackId || playing)) stopAuto();
  });
  async function runAutotrack(mode: 'step' | 'all') {
    if (!project || !source || auto) return;
    if (playing) frameBar?.togglePlay();
    if (centrings.size) {
      // The run is for the track and frame showing when the button was pressed: if the student has
      // moved on while the tracker was being centred, it does not start.
      const [was, on, wasOn] = [selected, index, trackerOn];
      const mine = (waiting = {}); // in place of an earlier press still waiting
      // Every track's: a run drops one that ends during it. A later tap has its own: wait for that too.
      while (waiting === mine && centrings.size) await Promise.all(centrings.values());
      if (waiting !== mine) return;
      waiting = null;
      if (destroyed || !project || !source || auto || playing || step !== 'track' || selected !== was || index !== on || trackerOn !== wasOn) return;
    }
    const tr = selTrack;
    const from = nearestStep(project.clip, index);
    const at = tr && getMark(tr, from);
    if (!tr || !at) {
      // Nothing to start from: place the tracker first.
      trackMode = 'auto';
      toast(t('auto.needMark'));
      return;
    }
    const id = tr.id;
    // The student's tracker size (the box they see); else estimated from the mark.
    const radius = trackerOn ? trackerR[id] : undefined;
    autoTrackId = id;
    const run = (auto = { stop: false, frame: from, marked: 0 });
    let ended = () => {};
    runEnded = new Promise((go) => (ended = go));
    const mine = autoMarks.get(id) ?? new Set<number>();
    autoMarks.set(id, mine);
    // Earlier flags stay unless this run marks their step again (see runChecks): a step it searched
    // but did not mark keeps the mark and the flag it had.
    const searched = new Set<number>();
    const unsure = new Set<number>();
    const frames = clipFrames(project.clip);
    // Both ways from the mark: forward to the end of the clip, then backward to its start. Each
    // uses the student's own template; the track's marks on the far side (as they are when the pass
    // starts, so the backward pass uses what the forward one placed) help the first predictions.
    const marksNow = () => {
      const now = project!.tracks.find((x) => x.id === id) ?? tr;
      return markedSteps(now, project!.clip).map((f) => [f, ...getMark(now, f)!] as [number, number, number]);
    };
    const ahead = frames.filter((f) => f > from);
    const passes = [
      { backward: false, steps: mode === 'step' ? ahead.slice(0, 1) : ahead, history: () => marksNow().filter((h) => h[0] < from) },
      { backward: true, steps: mode === 'step' ? [] : frames.filter((f) => f < from).reverse(), history: () => marksNow().filter((h) => h[0] > from) },
    ];
    // One undo entry for the whole run, made at its first mark (a run that marks nothing leaves
    // none); the marks then go straight into the project.
    let seq = editSeq;
    let recorded = false;
    const results: RunResult[] = [];
    let failed = '';
    const reader = frameReader(source);
    const span = [from, from];
    try {
      for (const pass of passes) {
        if (run.stop || editSeq !== seq || destroyed) break;
        if (!pass.steps.length) continue;
        results.push(
          await autotrack({
            from,
            at,
            steps: pass.steps,
            backward: pass.backward,
            stepSize: project.clip.step,
            radius,
            track: { centre: tr.centre === true },
            history: pass.history(),
            frame: reader,
            existing: (f) => {
              const now = project?.tracks.find((x) => x.id === id);
              return !now || getMark(now, f) === undefined ? 'none' : mine.has(f) ? 'auto' : 'hand';
            },
            onmark: (f, m) => {
              if (!recorded) {
                historyRecord(editable(), t('edit.autotrack', { name: tr.name }));
                historyTick++;
                seq = ++editSeq;
                recorded = true;
              }
              updateTrack(id, (x) => setMark(x, f, [m.x, m.y]));
              mine.add(f);
              searched.add(f);
              if (m.uncertain) unsure.add(f);
              run.marked++;
              span[0] = Math.min(span[0]!, f);
              span[1] = Math.max(span[1]!, f);
              changed();
            },
            onstep: (f) => {
              run.frame = f;
              index = f; // the video follows the run
            },
            // Any other change (an edit, undo, leaving Track) stops the run.
            stopped: () => run.stop || editSeq !== seq || !project || destroyed,
            // The other tracks' marks on that step (not ones flagged to check): their objects are not
            // this one (FR-TRK-06). One entry per track, in the same order every time.
            others: (f) => (project?.tracks ?? []).filter((x) => x.id !== id).map((x) => (toCheck[x.id]?.includes(f) ? undefined : getMark(x, f))),
          }),
        );
      }
    } catch (e) {
      console.error(e);
      failed = e instanceof Error ? e.message : String(e);
    } finally {
      auto = null;
      ended(); // those waiting go on after the rest of this function, which does not wait
    }
    if (destroyed) return; // left the project: its marks are saved; nothing to say
    // Flags on marks still the run's (an undo during the run may have taken them away; a mark it
    // replaced was the run's before, so it is still in `mine`).
    setChecks(id, runChecks(toCheck[id] ?? [], searched, unsure, (f) => mine.has(f)));
    rebaseGraph();
    if (mode === 'step') {
      // One step: move there when it was marked (or the student had marked it); else say why not.
      const r = results[0];
      const stoppedStep = run.stop || r?.end === 'stopped' || editSeq !== seq;
      if (failed) toast(t('auto.failed', { n: run.marked, message: failed }));
      else if (stoppedStep) return;
      else if (!r) toast(t('auto.stepEnd'));
      else if (r.end === 'edge') toast(t('auto.edge'));
      else if (r.end === 'end' || r.end === 'mark') {
        index = r.frame;
        if (unsure.has(r.frame)) toast(t('auto.checkOne'));
      } else if (r.end === 'left') toast(t('auto.stepLeft'));
      else if (r.end === 'ambiguous') toast(t('auto.stepAmbiguous', { f: r.frame }));
      else toast(t('auto.stepLost', { f: ahead[0]! }));
      if (!(r && (r.end === 'end' || r.end === 'mark'))) index = from;
      return;
    }
    if (results.length && results.every((r) => r.end === 'edge')) {
      toast(t('auto.edge'));
      return;
    }
    const stopped = !failed && (run.stop || results.some((r) => r.end === 'stopped') || editSeq !== seq);
    const lost = results.find((r) => r.end === 'lost' || r.end === 'ambiguous');
    // Frames in the run's range still without a mark: the gaps it left (FR-TRK-06).
    const now = project.tracks.find((x) => x.id === id);
    const gaps = run.marked && now ? frames.filter((f) => f >= span[0]! && f <= span[1]! && getMark(now, f) === undefined).length : 0;
    const summary = runSummary({ marked: run.marked, span: [span[0]!, span[1]!], ends: results, gaps, toCheck: (toCheck[id] ?? []).length, stopped, failed: failed || undefined });
    // Undo from the notice only while the run is still the latest change (an undo or an edit may have stopped it).
    toast(summary, recorded && editSeq === seq ? undoIfLatest() : undefined);
    // Back to the student's mark, or to where the object was lost.
    if (!stopped) index = lost && !failed ? lost.frame : from;
  }

  // Analyse: the graph and fits are saved with the project but are not undo steps (FR-PRJ-03
  // covers marks, calibration, axes and clip).
  function setGraph(g: Graph) {
    // Its range and view are in today's unit: say so, for the next time it opens.
    const unit = worldFrame(project!.axes, project!.calibration).unit;
    project!.graphs = [{ ...g, unit }, ...project!.graphs.slice(1)];
    changed();
  }
  /** Something left the app: the Export step is ticked, and stays ticked (not an undo step). */
  // A share sheet can stay open after the student has left the project: its export is not saved
  // into a closed project. (Leaving only the Export step still counts.)
  let closed = false;
  $effect(() => () => {
    closed = true;
  });
  function exported(id: string) {
    if (!project || closed || project.id !== id) return;
    project.exported = new Date().toISOString();
    changed(false);
  }
  /** One model per track on graph 0. */
  function setFit(f: Fit) {
    project!.fits = [...project!.fits.filter((x) => !(x.graph === 0 && x.track === f.track)), f];
    changed();
  }
  /** A new track is shown on a graph that was already saved (one never saved shows every track). */
  /** A new track joins the graph's shown tracks (an empty list already means every track). */
  function showOnGraph(id: string) {
    const g = project?.graphs[0];
    if (!g || g.tracks.length === 0 || g.tracks.includes(id)) return;
    project!.graphs = [{ ...g, tracks: [...g.tracks, id] }, ...project!.graphs.slice(1)];
    changed(); // saved with the track (the edit before it was already handed to the autosaver)
  }
  /** The fit range and the pan and zoom window are in the graph's units. Clip, stick and axes
   *  changes move what those values mean (t = 0, frame rate, pixels to metres), so after them both
   *  go back to all the points and the data's own window. After a mark change the range is kept
   *  unless it now covers no point. */
  function rebaseGraph() {
    const p = project;
    const g = p?.graphs[0];
    if (!p || !g || (!g.range && !g.view)) return;
    let next = g;
    if (lastEditMovedAxis) {
      next = { ...g, unit: worldFrame(p.axes, p.calibration).unit };
      delete next.range;
      delete next.view;
    } else if (g.range) {
      const [a, b] = g.range;
      const xs = graphXs({ tracks: p.tracks, clip: p.clip, ptsUs, axes: p.axes, cal: p.calibration, graph: g, estimator });
      if (!xs.some((v) => v >= a - 1e-12 && v <= b + 1e-12)) {
        next = { ...g };
        delete next.range;
      }
    }
    if (next !== g) p.graphs = [next, ...p.graphs.slice(1)];
  }
  let lastEditMovedAxis = false;

  function openTrackAt(f: number) {
    index = f;
    step = 'track';
  }

  const strip = $derived.by(() => {
    if (!tracking || !selTrack) return undefined;
    const marked = markedSteps(selTrack, clip);
    const gaps = gapFrames(selTrack, clip);
    return { ink: trackStyle(selTrack).ink, marked, gaps, label: t('track.strip', { name: selTrack.name, n: marked.length, g: gaps.length }) };
  });
  // Axes are done once looked at (the centred, level default is a fine choice) or changed.
  const axesMoved = $derived(!!source && !!project && (project.axes.angleDeg !== 0 || Math.abs(project.axes.origin[0] - up.width / 2) > 0.5 || Math.abs(project.axes.origin[1] - up.height / 2) > 0.5));
  const done = $derived(stepsDone(project, !!source && (axesVisited || axesMoved)));
  /** Which hint this is (Scale, Axes, Track, or placing the tracker), so it can be put away. */
  const hintKey = $derived(step === 'scale' || step === 'axes' ? step : step === 'track' && !hand ? (trackerOn ? 'autotrack' : 'track') : null);
  let hintsHidden = $state(hiddenHints());
  const hint = $derived(
    !hintKey || hintsHidden.includes(hintKey)
      ? undefined
      : step === 'scale' ? t('scale.hint') : step === 'axes' ? t('axes.hint') : t(trackerOn ? (trackerMark ? 'auto.hintReady' : 'auto.hintPlace') : autoAdvance ? 'track.hintAdvance' : 'track.hint'),
  );
  function dismissHint() {
    if (!hintKey) return;
    hideHint(hintKey);
    hintsHidden = hiddenHints();
  }
  const comingIn: Record<StepId, number> = { clip: 3, scale: 4, axes: 4, track: 5, analyse: 6, export: 7 };
</script>

<div class="app" class:fixed={step === 'analyse'}>
  <header class="topbar">
    <div class="topbar-start">
      <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <div class="title">
        <h1>{project?.name ?? record?.project.name ?? ''}</h1>
        <span class="status" role="status">{t(saveState === 'saved' ? 'save.saved' : saveState === 'saving' ? 'save.saving' : 'save.failed')}</span>
      </div>
    </div>
    <AppMenu />
    <div class="topbar-end">
      {#if step !== 'export'}
        <button type="button" class="icon-btn" aria-label={undoLabel ? t('history.undoWhat', { what: undoLabel }) : t('history.undo')} aria-disabled={!canUndo} onclick={undo}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
        </button>
        <button type="button" class="icon-btn" aria-label={redoLabel ? t('history.redoWhat', { what: redoLabel }) : t('history.redo')} aria-disabled={!canRedo} onclick={redo}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></svg>
        </button>
      {/if}
    </div>
  </header>

  <Stepper current={step} {done} onselect={(s) => (step = s)} />

  {#if project && step === 'export'}
    <ExportStep
      {project}
      {source}
      {ptsUs}
      {index}
      {selected}
      {estimator}
      hasVideo={videoAvailable}
      getMedia={() => library.mediaFile(project!.media.sha256)}
      thumbnail={record?.thumbnail ?? null}
      {toast}
      onexported={exported}
    />
  {:else if project && missingVideo}
    <section class="attach" aria-labelledby="attach-title">
      <h2 id="attach-title">{t('attach.title')}</h2>
      <p>{t('attach.body', { name: project.media.name, size: formatBytes(project.media.bytes) })}</p>
      {#if attachError}<p class="problem" role="alert">{attachError}</p>{/if}
      {#if attachState === 'mismatch'}<p class="problem" role="alert">{t('attach.mismatch', { name: project.media.name, size: formatBytes(project.media.bytes) })}</p>{/if}
      <label class="btn" class:disabled={attachState === 'checking'}>
        {attachState === 'checking' ? t('attach.checking') : t('attach.choose')}
        <input class="visually-hidden" type="file" accept="video/*,.mov,.mp4,.webm" disabled={attachState === 'checking'} onchange={attach} />
      </label>
    </section>
  {:else if source && project && step === 'analyse'}
    <AnalyseStep
      {source}
      tracks={project.tracks}
      {clip}
      {ptsUs}
      axes={project.axes}
      cal={project.calibration}
      graph={project.graphs[0]}
      fits={project.fits}
      bind:index
      bind:selected
      bind:estimator
      onsetgraph={setGraph}
      onsetfit={setFit}
      ongotrack={openTrackAt}
      ongoscale={() => (step = 'scale')}
      ondeletemark={(id, f) => deleteMark(id, f)}
    />
  {:else if source && project}
    <VideoCanvas
      bind:this={videoCanvas}
      {source}
      bind:index
      min={tracking ? clip.start : 0}
      max={tracking ? lastStepFrame : source.ptsUs.length - 1}
      step={tracking ? clip.step : 1}
      {valueText}
      {hint}
      onhintdismiss={dismissHint}
      mode={step === 'track' && trackerOn && !auto ? t('auto.modeBadge') : undefined}
      bind:view
      bind:hand
      {loupe}
      {playing}
      ontoggleplay={() => (step === 'clip' ? clipStep : frameBar)?.togglePlay()}
    >
      {#snippet overlay()}
        {#if step === 'scale'}
          <ScaleOverlay {cal} width={up.width} height={up.height} zoom={view.zoom} onchange={placeStick} onloupe={(r) => (loupe = r)} onreveal={reveal} />
        {:else if step === 'axes'}
          <AxesOverlay axes={project!.axes} cal={project!.calibration} width={up.width} height={up.height} zoom={view.zoom} {snap} onchange={setAxes} onloupe={(r) => (loupe = r)} onreveal={reveal} />
        {:else if step === 'track'}
          <TrackOverlay
            tracks={project!.tracks}
            {selected}
            {clip}
            {ptsUs}
            frame={index}
            width={up.width}
            height={up.height}
            zoom={view.zoom}
            {hand}
            bind:cursor
            check={checkList}
            {tracker}
            onresize={resizeTracker}
            onplace={place}
            circle={trackerOn}
            onmovemark={moveMark}
            onloupe={(r) => (loupe = r)}
            onreveal={reveal}
          />
        {/if}
      {/snippet}
    </VideoCanvas>
    {#if step === 'clip'}
      <ClipStep bind:this={clipStep} {ptsUs} bind:clip={() => project!.clip, setClip} bind:index bind:playing bind:speed ready={(f) => source!.hasFrame(f)} />
    {:else if step === 'scale' || step === 'axes' || step === 'track'}
      <FrameBar
        bind:this={frameBar}
        {ptsUs}
        clip={project.clip}
        bind:index
        bind:playing
        {speed}
        ready={(f) => source!.hasFrame(f)}
        stride={tracking ? clip.step : 1}
        min={tracking ? clip.start : 0}
        max={tracking ? lastStepFrame : undefined}
        {strip}
      />
      {#if step === 'scale'}
        <ScaleStep {cal} set={!!project.calibration} onchange={setLength} />
      {:else if step === 'axes'}
        <AxesStep axes={project.axes} bind:snap onchange={setAxes} />
      {:else}
        <TrackStep
          tracks={project.tracks}
          bind:selected
          {clip}
          frame={index}
          bind:autoAdvance
          onadd={addTrack}
          ondeletemark={() => deleteMark()}
          ongoto={(f) => (index = f)}
          onrename={rename}
          onrenametrack={renameTrack}
          onlook={setLook}
          onoverlay={setOverlay}
          oncentre={setCentre}
          onfill={fill}
          ondeletetrack={deleteTrack}
          autoRunning={!!auto}
          {nextCheck}
          checkCount={checkList.length}
          {trackerSize}
          trackerSide={tracker ? 2 * tracker.half + 1 : undefined}
          {trackerClamped}
          autoAllowed={autoAllowed}
          bind:mode={trackMode}
          onsize={setTrackerSize}
          onstepauto={() => runAutotrack('step')}
          onall={() => runAutotrack('all')}
          onstopauto={stopAuto}
          oncheck={goToCheck}
        />
      {/if}
    {:else}
      <p class="later">{t('step.comingIn', { n: comingIn[step] })}</p>
    {/if}
  {:else if openError}
    <p class="problem" role="alert">{openError}</p>
  {:else}
    <p class="opening" role="status">{t('video.opening')}</p>
  {/if}
</div>

<style>
  .app { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--page); }
  /* Analyse: the Graph and Table panels scroll inside a workspace one window tall. If the window
     is too short for the panel's minimum (landscape phone, large text), the workspace scrolls
     instead, so the results can always be reached. */
  .app.fixed { height: 100dvh; min-height: 0; overflow-y: auto; }
  .title { flex: 1; min-width: 0; display: flex; flex-direction: column; padding-left: 2px; }
  .topbar h1 { display: block; font-size: 1rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .status { font-size: 0.75rem; opacity: 0.85; }
  .opening { margin: 0; padding: 48px 16px; text-align: center; background: var(--video-bg); color: #cfd8de; }
  .problem { margin: 16px; padding: 12px; border: 2px solid var(--danger); border-radius: var(--radius); background: var(--surface); font-size: 0.9375rem; line-height: 1.45; }
  .later { margin: 16px; color: var(--muted); font-size: 0.875rem; }
  .attach { margin: 16px; padding: 16px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; }
  .attach h2 { margin: 0; font-size: 1.0625rem; }
  .attach p { margin: 0; font-size: 0.9375rem; line-height: 1.45; }
  .attach .problem { margin: 0; }
  .attach .disabled { opacity: 0.6; pointer-events: none; }
  header .icon-btn[aria-disabled='true'] { opacity: 0.45; }
</style>
