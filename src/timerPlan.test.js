import { describe, it, expect } from "vitest";
import { timerPlan, currentStepIndex, timerPhase, formatTimerClock } from "./timerPlan";

// The pour schedule BrewForm writes: each row is its own volume + the time
// (seconds from the start) it happens at.
const pourover = {
  pours: [
    { time_s: 0, water_g: 50 },
    { time_s: 45, water_g: 100 },
    { time_s: 90, water_g: 100 },
  ],
  brew_time_s: 120,
  water_g: 250,
};

describe("timerPlan", () => {
  it("builds running pour-to targets from the schedule", () => {
    const plan = timerPlan(pourover);
    expect(plan.kind).toBe("pours");
    expect(plan.canRun).toBe(true);
    expect(plan.steps).toEqual([
      { at: 0, totalG: 50 },
      { at: 45, totalG: 150 },
      { at: 90, totalG: 250 },
    ]);
    expect(plan.totalSec).toBe(120); // governed by the logged brew time
    expect(plan.poursEnd).toBe(90);
    expect(plan.totalG).toBe(250);
  });

  it("finishes at the last pour when the brew time is shorter or missing", () => {
    const plan = timerPlan({ pours: pourover.pours });
    expect(plan.totalSec).toBe(90);
    expect(plan.poursEnd).toBe(90);
  });

  it("inherits the previous time for a pour with no minute logged", () => {
    const plan = timerPlan({
      pours: [
        { time_s: 0, water_g: 50 },
        { time_s: null, water_g: 100 },
        { time_s: 60, water_g: 100 },
      ],
    });
    expect(plan.steps).toEqual([
      { at: 0, totalG: 50 },
      { at: 0, totalG: 150 },
      { at: 60, totalG: 250 },
    ]);
  });

  it("skips pour rows with no volume", () => {
    const plan = timerPlan({
      pours: [
        { time_s: 0, water_g: 50 },
        { time_s: 30, water_g: null },
        { time_s: 60, water_g: 100 },
      ],
    });
    expect(plan.steps).toEqual([
      { at: 0, totalG: 50 },
      { at: 60, totalG: 150 },
    ]);
  });

  it("falls back to a plain countdown when there are no usable pours", () => {
    const plan = timerPlan({ brew_time_s: 30, water_g: 36, method: "Espresso" });
    expect(plan.kind).toBe("countdown");
    expect(plan.canRun).toBe(true);
    expect(plan.steps).toEqual([]);
    expect(plan.totalSec).toBe(30);
    expect(plan.totalG).toBe(36);
  });

  it("has nothing to run without pours or a brew time", () => {
    expect(timerPlan({}).canRun).toBe(false);
    expect(timerPlan({ brew_time_s: 0 }).canRun).toBe(false);
    expect(timerPlan(null).canRun).toBe(false);
    // pours that add up to zero seconds have no timeline either
    expect(timerPlan({ pours: [{ time_s: 0, water_g: 50 }] }).canRun).toBe(false);
  });

  it("counts pours that only have a start time off the logged time", () => {
    const plan = timerPlan({
      pours: [
        { time_s: 0, water_g: 50 },
        { time_s: 0, water_g: 100 },
      ],
      brew_time_s: 60,
    });
    expect(plan.steps.map((s) => s.totalG)).toEqual([50, 150]);
    expect(plan.totalSec).toBe(60);
  });
});

describe("currentStepIndex", () => {
  const steps = [
    { at: 0, totalG: 50 },
    { at: 45, totalG: 150 },
    { at: 90, totalG: 250 },
  ];

  it("returns the last step whose time has passed", () => {
    expect(currentStepIndex(steps, -1)).toBe(-1);
    expect(currentStepIndex(steps, 0)).toBe(0);
    expect(currentStepIndex(steps, 44.9)).toBe(0);
    expect(currentStepIndex(steps, 45)).toBe(1);
    expect(currentStepIndex(steps, 200)).toBe(2);
  });

  it("handles an empty schedule", () => {
    expect(currentStepIndex([], 10)).toBe(-1);
    expect(currentStepIndex(undefined, 10)).toBe(-1);
  });
});

describe("timerPhase", () => {
  const plan = timerPlan(pourover);

  it("waits before the first pour if it isn't at zero", () => {
    const lateStart = timerPlan({ pours: [{ time_s: 10, water_g: 100 }], brew_time_s: 60 });
    expect(timerPhase(lateStart, 0).phase).toBe("before");
    expect(timerPhase(lateStart, 9.9).phase).toBe("before");
    expect(timerPhase(lateStart, 10).phase).toBe("pour");
  });

  it("shows the live pour step between targets", () => {
    expect(timerPhase(plan, 0)).toMatchObject({ phase: "pour", index: 0, next: 1 });
    expect(timerPhase(plan, 46)).toMatchObject({ phase: "pour", index: 1, next: 2 });
    expect(timerPhase(plan, 90)).toMatchObject({ phase: "pour", index: 2, next: -1 });
  });

  it("keeps the last pour live while the brew time draws down", () => {
    expect(timerPhase(plan, 89.9)).toMatchObject({ phase: "pour", index: 1, draining: false });
    expect(timerPhase(plan, 90)).toMatchObject({ phase: "pour", index: 2, draining: true });
    expect(timerPhase(plan, 119.9).draining).toBe(true);
    expect(timerPhase(plan, 120)).toMatchObject({ phase: "done", draining: false });
  });

  it("never drains when the last pour is the final moment", () => {
    const atEnd = timerPlan({ pours: pourover.pours, brew_time_s: 90 });
    expect(timerPhase(atEnd, 89.9).draining).toBe(false);
    expect(timerPhase(atEnd, 90).phase).toBe("done");
    expect(timerPhase(atEnd, 95).phase).toBe("done");
  });

  it("treats a countdown plan as a single live phase until done", () => {
    const countdown = timerPlan({ brew_time_s: 30 });
    expect(timerPhase(countdown, 0)).toMatchObject({ phase: "pour", index: -1, draining: false });
    expect(timerPhase(countdown, 29).phase).toBe("pour");
    expect(timerPhase(countdown, 30).phase).toBe("done");
  });

  it("is done from the start when there is nothing to run", () => {
    expect(timerPhase(timerPlan({}), 0).phase).toBe("done");
  });
});

describe("formatTimerClock", () => {
  it("formats mm:ss, rolling into hours only when needed", () => {
    expect(formatTimerClock(0)).toBe("0:00");
    expect(formatTimerClock(9)).toBe("0:09");
    expect(formatTimerClock(90)).toBe("1:30");
    expect(formatTimerClock(125.9)).toBe("2:05");
    expect(formatTimerClock(3600)).toBe("1:00:00");
    expect(formatTimerClock(3661)).toBe("1:01:01");
    expect(formatTimerClock(-5)).toBe("0:00");
    expect(formatTimerClock(undefined)).toBe("0:00");
  });
});
