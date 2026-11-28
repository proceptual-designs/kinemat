import { describe, expect, it } from 'vitest';
import { AWAY_COUNTS_AS_LAUNCH_MS, CHECK_EVERY_MS, isRelaunch, LAUNCH_WINDOW_MS, shouldApplyNow, shouldCheck, type ApplyState } from './updatePolicy';

describe('update checks (NFR-OFF-02)', () => {
  it('checks on Home at once, then at most every 15 minutes, and never offline', () => {
    expect(shouldCheck(1000, null, true, true)).toBe(true);
    expect(shouldCheck(1000 + CHECK_EVERY_MS - 1, 1000, true, true)).toBe(false);
    expect(shouldCheck(1000 + CHECK_EVERY_MS, 1000, true, true)).toBe(true);
    expect(shouldCheck(1000, null, false, true)).toBe(false);
  });

  it('never checks away from Home (in a project, New project or the bin)', () => {
    expect(shouldCheck(1000, null, true, false)).toBe(false);
    expect(shouldCheck(1000 + CHECK_EVERY_MS, 1000, true, false)).toBe(false);
  });
});

describe('installing an update (FR-SET-05: next launch, never mid-session)', () => {
  const launch: ApplyState = { sinceLaunchMs: 2000, interacted: false, route: 'home', otherTabs: false };

  it('installs at a launch on Home or New project', () => {
    expect(shouldApplyNow(launch)).toBe(true);
    expect(shouldApplyNow({ ...launch, route: 'new' })).toBe(true);
  });

  it('waits once the launch is over, or the student has started doing something', () => {
    expect(shouldApplyNow({ ...launch, sinceLaunchMs: LAUNCH_WINDOW_MS + 1 })).toBe(false);
    expect(shouldApplyNow({ ...launch, interacted: true })).toBe(false);
  });

  it('never installs inside a project, in the bin, or with another Kinemat tab open', () => {
    expect(shouldApplyNow({ ...launch, route: 'project' })).toBe(false);
    expect(shouldApplyNow({ ...launch, route: 'bin' })).toBe(false);
    expect(shouldApplyNow({ ...launch, otherTabs: true })).toBe(false);
  });

  it('counts only a long time away as a new launch (not a trip to the file picker)', () => {
    expect(isRelaunch(AWAY_COUNTS_AS_LAUNCH_MS)).toBe(true);
    expect(isRelaunch(20_000)).toBe(false);
  });
});
