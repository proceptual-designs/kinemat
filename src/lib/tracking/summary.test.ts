import { describe, expect, it } from 'vitest';
import { runSummary, type RunSummary } from './summary';

const base: RunSummary = { marked: 84, span: [0, 90], ends: [{ end: 'end', frame: 90 }], gaps: 0, toCheck: 0, stopped: false };

describe('runSummary', () => {
  it('says what a clean run marked, and nothing more', () => {
    expect(runSummary(base)).toBe('Autotrack marked 84 frames, from frame 0 to 90.');
  });

  it('counts the gaps in the marked range and points to Go to gap', () => {
    expect(runSummary({ ...base, gaps: 1 })).toContain('1 frame in that range has no mark: Go to gap takes you to it.');
    expect(runSummary({ ...base, gaps: 3 })).toContain('3 frames in that range have no mark: Go to gap takes you to each.');
  });

  it('counts the marks to check and points to Check', () => {
    expect(runSummary({ ...base, toCheck: 1 })).toContain('1 mark to check: Check takes you to it.');
    expect(runSummary({ ...base, toCheck: 2 })).toContain('2 marks to check: Check takes you to each in turn.');
  });

  it('says where it lost the object and how to carry on (FR-TRK-06)', () => {
    const s = runSummary({ ...base, marked: 46, span: [0, 45], ends: [{ end: 'lost', frame: 46 }, { end: 'end', frame: 0 }], gaps: 2, toCheck: 1 });
    expect(s).toBe(
      'Autotrack marked 46 frames, from frame 0 to 45. It lost the object at frame 46. Mark the object there by hand, then press All to carry on from that mark. ' +
        '2 frames in that range have no mark: Go to gap takes you to each. 1 mark to check: Check takes you to it.',
    );
  });

  it('tells two look-alikes apart from a lost object, and names a mark it stopped at', () => {
    const s = runSummary({ ...base, ends: [{ end: 'mark', frame: 60 }, { end: 'ambiguous', frame: 12 }] });
    expect(s).toContain('It stopped at your mark on frame 60.');
    expect(s).toContain('At frame 12, two objects that look the same were too close to tell apart. Mark the object there by hand');
  });

  it('gives the carry-on step once when the run stopped both ways', () => {
    const s = runSummary({ ...base, ends: [{ end: 'lost', frame: 80 }, { end: 'ambiguous', frame: 12 }] });
    expect(s).toBe(
      'Autotrack marked 84 frames, from frame 0 to 90. It lost the object at frame 80. At frame 12, two objects that look the same were too close to tell apart. ' +
        'Mark the object on each of those frames by hand, then press All to carry on from each mark.',
    );
  });

  it('when stopped or failed, does not say where it would have gone next, or count gaps an undo may have made', () => {
    expect(runSummary({ ...base, marked: 10, stopped: true, gaps: 9, ends: [{ end: 'lost', frame: 11 }] })).toBe('Autotrack stopped after 10 frames.');
    expect(runSummary({ ...base, marked: 3, failed: 'no frames', ends: [{ end: 'lost', frame: 4 }] })).toBe('Autotrack stopped after 3 frames: no frames');
  });

  it('says so when it could not follow the object at all, without counting gaps', () => {
    expect(runSummary({ ...base, marked: 0, ends: [{ end: 'lost', frame: 1 }], gaps: 5 })).toBe(
      'Autotrack could not follow the object from this mark. It lost the object at frame 1. Mark the object there by hand, then press All to carry on from that mark.',
    );
  });
});
