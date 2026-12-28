// Turning a logged brew into a guided-timer plan.
//
// A brew stores its pour schedule as siblings: each row carries its own water
// volume and the wall-clock time (seconds from the start) at which that pour
// should happen. A timer needs the other view of the same data — the running
// total the user is pouring *to* at each moment — so this module builds that,
// plus the total brew time to count up to. Pure helpers only: BrewTimer calls
// them every tick and the tests can pin the edge cases without a browser.

import { num } from "./brew";

/**
 * @typedef {{ at: number, totalG: number }} TimerStep
 * @typedef {{
 *   kind: "pours" | "countdown",
 *   canRun: boolean,
 *   steps: TimerStep[],
 *   poursEnd: number | null,   // time of the last pour, seconds
 *   totalG: number | null,     // scale the user should reach, grams
 *   totalSec: number | null,   // when the timer says time's up
 * }} TimerPlan
 */

/**
 * Build the timer plan for a brew.
 *
 * `kind: "pours"` is the normal case: a pour schedule to follow. Steps whose
 * water volume is missing are skipped (there's no target to pour to), and a
 * pour with no recorded time inherits the previous step's time so a real pour
 * isn't dropped just because the log left the minute blank.
 *
 * If there are no usable pours, a brew that still has a total time (espresso,
 * French press, an immersion steep) becomes a plain `"countdown"`. Without
 * either there is nothing to time, and `canRun` is false so the History button
 * stays hidden rather than opening an empty screen.
 */
export function timerPlan(brew) {
  const pours = Array.isArray(brew?.pours) ? brew.pours : [];
  /** @type {TimerStep[]} */
  const steps = [];
  let running = 0;
  let lastAt = 0;
  for (const p of pours) {
    const addG = num(p?.water_g);
    if (addG == null || addG <= 0) continue;
    const at = num(p?.time_s);
    const when = at == null ? lastAt : Math.max(at, 0);
    running += addG;
    steps.push({ at: when, totalG: running });
    lastAt = when;
  }

  const loggedTime = num(brew?.brew_time_s);
  const loggedWater = num(brew?.water_g);
  const poursEnd = steps.length ? steps[steps.length - 1].at : null;

  if (steps.length === 0) {
    if (loggedTime == null || loggedTime <= 0) {
      return {
        kind: "countdown",
        canRun: false,
        steps: [],
        poursEnd: null,
        totalG: loggedWater,
        totalSec: null,
      };
    }
    return {
      kind: "countdown",
      canRun: true,
      steps: [],
      poursEnd: null,
      totalG: loggedWater,
      totalSec: loggedTime,
    };
  }

  // The timer runs until whichever runs longer: the last pour, or the logged
  // brew time. A pour schedule that ends before the logged total gets a
  // drawdown phase in between; one that ends after it simply finishes at the
  // final pour.
  const totalSec = Math.max(poursEnd ?? 0, loggedTime && loggedTime > 0 ? loggedTime : 0);
  return {
    kind: "pours",
    canRun: totalSec > 0,
    steps,
    poursEnd,
    totalG: steps.length ? running : loggedWater,
    totalSec: totalSec > 0 ? totalSec : null,
  };
}

/**
 * Index of the step the user should be pouring to at `elapsed` seconds:
 * the last step whose time has passed, or -1 before the first one.
 */
export function currentStepIndex(steps, elapsed) {
  if (!Array.isArray(steps)) return -1;
  let index = -1;
  for (let i = 0; i < steps.length; i += 1) {
    if (steps[i].at <= elapsed) index = i;
    else break;
  }
  return index;
}

/**
 * What the timer screen should say right now.
 *
 *   "before"  the first step hasn't come due yet
 *   "pour"    a pour target is live (step index points at it; -1 for a plain
 *             countdown, which has no steps)
 *   "done"    the clock reached the end
 *
 * `draining` is true once the last pour's time has passed while the logged
 * brew time still runs on. The last pour stays the live instruction through
 * that stretch — the pour takes seconds the log never recorded — and the
 * screen adds "then let it draw down" underneath rather than replacing the
 * target the user is still reaching for.
 */
export function timerPhase(plan, elapsed) {
  if (!plan || !plan.canRun) return { phase: "done", index: -1, next: -1, draining: false };
  if (elapsed >= plan.totalSec) {
    return { phase: "done", index: plan.steps.length - 1, next: -1, draining: false };
  }

  if (plan.kind === "countdown") {
    return { phase: "pour", index: -1, next: -1, draining: false };
  }

  const index = currentStepIndex(plan.steps, elapsed);
  const next = index + 1 < plan.steps.length ? index + 1 : -1;
  if (index === -1) return { phase: "before", index, next, draining: false };

  const atLastStep = index === plan.steps.length - 1;
  const draining = atLastStep && plan.totalSec > plan.poursEnd && elapsed >= plan.poursEnd;
  return { phase: "pour", index, next, draining };
}

/** Seconds -> "m:ss" for the timer's big clock. Hours still read as hours. */
export function formatTimerClock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}
