import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pause, Play, X } from "lucide-react";
import { TOKENS, SANS, MONO, SERIF } from "./tokens";
import { t, useLang, presetLabel, brewName } from "./i18n";
import { num, outputFieldKey } from "./brew";
import { timerPlan, timerPhase, formatTimerClock } from "./timerPlan";
import { track } from "./analytics";

// The guided timer: replays a logged brew's own pour schedule as a live
// briefing — one big clock, one instruction ("pour to 150 g"), the upcoming
// step, and a beep/vibrate on every boundary. It never invents a recipe; the
// plan comes straight from the brew the user picked in History (timerPlan).
//
// Timing is measured against performance.now() rather than by counting
// setInterval ticks: a phone that throttles timers in the background, or a
// slow repaint, still lands on the right second when the screen wakes up.

function useAudioCue() {
  const ctxRef = useRef(null);

  const ensure = () => {
    if (ctxRef.current) return ctxRef.current;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctxRef.current = new Ctx();
    } catch {
      ctxRef.current = null;
    }
    return ctxRef.current;
  };

  const cue = ({ freq = 880, pulses = 1, ms = 110 } = {}) => {
    try {
      const ctx = ensure();
      if (ctx) {
        if (ctx.state === "suspended") ctx.resume?.();
        const t0 = ctx.currentTime + 0.02;
        for (let i = 0; i < pulses; i += 1) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          const start = t0 + i * 0.2;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.22, start + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
          osc.connect(gain).connect(ctx.destination);
          osc.start(start);
          osc.stop(start + ms / 1000 + 0.02);
        }
      }
    } catch {
      // No audio support (or blocked) is fine — the visual cue still fires.
    }
    try {
      if (navigator.vibrate) {
        navigator.vibrate(pulses > 1 ? [110, 80, 110, 80, 110] : [110]);
      }
    } catch {
      // Vibration is best-effort; some browsers throw without a gesture.
    }
  };

  return { ensure, cue };
}

function metaParts(brew) {
  const parts = [];
  if (brew?.method) parts.push(presetLabel(brew.method));
  const dose = num(brew?.dose_g);
  if (dose != null) parts.push(`${t("field.dose")} ${dose} g`);
  const water = num(brew?.water_g);
  if (water != null) parts.push(`${t(outputFieldKey(brew?.method))} ${water} g`);
  const temp = num(brew?.water_temp_c);
  if (temp != null) parts.push(`${t("field.temp")} ${temp} °C`);
  return parts;
}

export default function BrewTimer({ brew, onSave, onClose }) {
  useLang();
  const plan = useMemo(() => timerPlan(brew), [brew]);
  const { ensure: ensureAudio, cue } = useAudioCue();

  // "idle" shows the plan and waits for the user to be ready; "running" ticks;
  // "paused" freezes; "done" offers to save the brew they just made.
  const [status, setStatus] = useState("idle");
  const [elapsedMs, setElapsedMs] = useState(0);

  const baseMsRef = useRef(0); // elapsed frozen at the last pause/finish
  const anchorRef = useRef(null); // performance.now() when the clock last started
  const announcedRef = useRef(-1);

  // The clock. Re-anchored on every tick from performance.now so throttling
  // never accumulates drift; stops itself exactly at the plan's end.
  useEffect(() => {
    if (status !== "running") return undefined;
    const totalMs = plan.totalSec * 1000;
    const id = setInterval(() => {
      const raw = baseMsRef.current + (performance.now() - anchorRef.current);
      if (raw >= totalMs) {
        baseMsRef.current = totalMs;
        anchorRef.current = null;
        setElapsedMs(totalMs);
        setStatus("done");
      } else {
        setElapsedMs(raw);
      }
    }, 100);
    return () => clearInterval(id);
  }, [status, plan.totalSec]);

  const elapsedSec = elapsedMs / 1000;
  const phase = timerPhase(plan, elapsedSec);

  // Boundary cues: one beep + buzz when a new pour target comes due, a
  // different note while the brew draws down, and a triple beep at the end.
  useEffect(() => {
    if (status === "idle" || status === "paused") return;
    let marker = null;
    if (phase.phase === "done") {
      // Only announce the clock actually running out, not a manual early finish.
      if (elapsedSec >= plan.totalSec - 0.01) marker = 10000;
    } else if (phase.phase === "pour" && phase.index >= 0) {
      marker = phase.draining ? 5000 + phase.index : phase.index;
    }
    if (marker == null || marker === announcedRef.current) return;
    announcedRef.current = marker;
    if (marker >= 10000) cue({ freq: 660, pulses: 3 });
    else if (marker >= 5000) cue({ freq: 660, pulses: 1 });
    else cue({ freq: 880, pulses: 1 });
  }, [elapsedMs, status, phase, plan.totalSec, cue]);

  // Keep the screen awake while the timer runs so a glance at the phone still
  // shows the target. Browsers release the lock on tab hide; re-requesting on
  // the next running transition covers that.
  useEffect(() => {
    let sentinel = null;
    if (status === "running" && navigator.wakeLock?.request) {
      navigator.wakeLock.request("screen").then((s) => {
        sentinel = s;
      }).catch(() => {});
    }
    return () => {
      try {
        sentinel?.release?.();
      } catch {
        // already released
      }
    };
  }, [status]);

  useEffect(() => {
    announcedRef.current = -1;
    baseMsRef.current = 0;
    anchorRef.current = null;
    setElapsedMs(0);
    setStatus("idle");
  }, [brew?.id]);

  const start = () => {
    ensureAudio(); // created inside the tap so iOS allows the beeps later
    baseMsRef.current = 0;
    anchorRef.current = performance.now();
    announcedRef.current = -1;
    setElapsedMs(0);
    setStatus("running");
    track("timer_started", { kind: plan.kind, steps: plan.steps.length });
  };

  const pause = () => {
    baseMsRef.current += performance.now() - anchorRef.current;
    anchorRef.current = null;
    setElapsedMs(baseMsRef.current);
    setStatus("paused");
  };

  const resume = () => {
    anchorRef.current = performance.now();
    setStatus("running");
  };

  const finishEarly = () => {
    if (status === "running" && anchorRef.current != null) {
      baseMsRef.current += performance.now() - anchorRef.current;
      anchorRef.current = null;
      setElapsedMs(baseMsRef.current);
    }
    setStatus("done");
  };

  const close = () => {
    if (status === "running" || status === "paused") {
      if (!window.confirm(t("timer.exitConfirm"))) return;
    }
    onClose();
  };

  const save = () => {
    const sec = Math.round(Math.min(elapsedSec, plan.totalSec));
    track("timer_saved", { kind: plan.kind, sec });
    onSave(sec);
  };

  const clock = formatTimerClock(elapsedSec);
  const totalClock = formatTimerClock(plan.totalSec);

  // The one line the user should be looking at.
  let instruction;
  if (status === "idle") instruction = t("timer.getReady");
  else if (status === "done" || phase.phase === "done") instruction = t("timer.timesUp");
  else if (plan.kind === "countdown") instruction = t("timer.countdown", { time: totalClock });
  else if (phase.phase === "before") instruction = t("timer.getReady");
  else instruction = t("timer.pourTo", { g: plan.steps[phase.index].totalG });

  const stepLine =
    status !== "idle" && status !== "done" && plan.kind === "pours" && phase.index >= 0
      ? t("timer.step", { n: phase.index + 1, total: plan.steps.length })
      : null;
  const nextStep =
    status !== "idle" && status !== "done" && phase.next >= 0 ? plan.steps[phase.next] : null;

  const currentRow = status !== "idle" && status !== "done" ? phase.index : -1;
  const rows = plan.steps;

  const primary =
    "bl-press bl-solid w-full py-3.5 rounded-sm flex items-center justify-center gap-2 text-[12px] uppercase tracking-[0.1em]";
  const secondary =
    "bl-press bl-quiet w-full py-3.5 rounded-sm flex items-center justify-center gap-2 text-[12px] uppercase tracking-[0.1em]";

  return (
    <div className="w-full max-w-[480px]">
      {/* Header row: close first so leaving is always one tap away. */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={close}
          aria-label={t("timer.close")}
          className="bl-press bl-quiet flex items-center justify-center"
          style={{ color: TOKENS.inkFaint, width: 32, height: 32, marginLeft: -6 }}
        >
          <X size={18} />
        </button>
        <span
          className="text-[10px] uppercase tracking-[0.14em]"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {t("timer.title")}
        </span>
        <span style={{ width: 32, height: 32, marginRight: -6 }} aria-hidden="true" />
      </div>

      {/* The live card: brew summary, big clock, NOW / NEXT. */}
      <div
        className="bl-paper rounded-sm px-5 py-5"
        style={{ background: TOKENS.card, border: `1px solid ${TOKENS.rule}` }}
      >
        <h2 style={{ fontFamily: SERIF, fontSize: 20, color: TOKENS.ink, lineHeight: 1.25 }}>
          {brewName(brew)}
        </h2>
        <p
          className="mt-1 text-[12px]"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {metaParts(brew).join(" · ")}
        </p>

        <p
          className="mt-5 text-center"
          role="timer"
          aria-label={`${clock} ${t("timer.of", { time: totalClock })}`}
          style={{
            fontFamily: MONO,
            fontSize: 64,
            fontWeight: 500,
            lineHeight: 1,
            letterSpacing: "-0.02em",
            color: status === "paused" ? TOKENS.inkFaint : TOKENS.espresso,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {clock}
        </p>
        <p
          className="mt-1.5 text-center text-[11px] uppercase tracking-[0.1em]"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {t("timer.of", { time: totalClock })}
        </p>

        <div className="mt-5 pt-4" style={{ borderTop: `1px solid ${TOKENS.rule}` }}>
          <div
            className="text-[10px] uppercase tracking-[0.14em]"
            style={{ fontFamily: MONO, color: TOKENS.espresso, fontWeight: 700 }}
          >
            {status === "idle" ? t("timer.ready") : t("timer.now")}
          </div>
          <p
            aria-live="polite"
            className="mt-1"
            style={{ fontFamily: SANS, fontWeight: 600, fontSize: 24, color: TOKENS.espresso }}
          >
            {instruction}
          </p>
          {stepLine && (
            <p className="mt-1 text-[12px]" style={{ fontFamily: MONO, color: TOKENS.inkFaint }}>
              {phase.draining
                ? `${stepLine} · ${t("timer.thenDrawDown")}`
                : stepLine}
            </p>
          )}

          {nextStep && (
            <div className="mt-4 flex items-baseline gap-3">
              <span
                className="text-[10px] uppercase tracking-[0.14em] shrink-0"
                style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
              >
                {t("timer.next")}
              </span>
              <span style={{ fontFamily: SANS, fontSize: 14, color: TOKENS.ink }}>
                {formatTimerClock(nextStep.at)} · {t("timer.pourTo", { g: nextStep.totalG })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 flex flex-col gap-2">
        {status === "idle" && (
          <button
            type="button"
            onClick={start}
            className={primary}
            style={{ background: TOKENS.espresso, color: TOKENS.card }}
          >
            <Play size={14} aria-hidden="true" />
            {t("timer.start")}
          </button>
        )}

        {status === "running" && (
          <>
            <button
              type="button"
              onClick={pause}
              className={primary}
              style={{ background: TOKENS.espresso, color: TOKENS.card }}
            >
              <Pause size={14} aria-hidden="true" />
              {t("timer.pause")}
            </button>
            <button
              type="button"
              onClick={finishEarly}
              className={secondary}
              style={{ fontFamily: MONO, color: TOKENS.inkFaint, border: `1px solid ${TOKENS.rule}` }}
            >
              <Check size={14} aria-hidden="true" />
              {t("timer.done")}
            </button>
          </>
        )}

        {status === "paused" && (
          <>
            <button
              type="button"
              onClick={resume}
              className={primary}
              style={{ background: TOKENS.espresso, color: TOKENS.card }}
            >
              <Play size={14} aria-hidden="true" />
              {t("timer.resume")}
            </button>
            <button
              type="button"
              onClick={finishEarly}
              className={secondary}
              style={{ fontFamily: MONO, color: TOKENS.inkFaint, border: `1px solid ${TOKENS.rule}` }}
            >
              <Check size={14} aria-hidden="true" />
              {t("timer.done")}
            </button>
          </>
        )}

        {status === "done" && (
          <>
            <button
              type="button"
              onClick={save}
              className={primary}
              style={{ background: TOKENS.espresso, color: TOKENS.card }}
            >
              <Check size={14} aria-hidden="true" />
              {t("timer.save")}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="bl-press bl-quiet py-2 text-[11px] uppercase tracking-[0.1em]"
              style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
            >
              {t("timer.discard")}
            </button>
          </>
        )}
      </div>

      {/* The whole plan, so the next pours are visible without waiting. */}
      {rows.length > 0 && (
        <div
          className="mt-4 rounded-sm px-4 py-4"
          style={{ background: TOKENS.card, border: `1px solid ${TOKENS.rule}` }}
        >
          <div
            className="text-[10px] uppercase tracking-[0.14em] mb-2"
            style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
          >
            {t("timer.plan")}
          </div>
          <ol className="flex flex-col gap-2">
            {rows.map((step, i) => {
              const isDone = status !== "idle" && (status === "done" || (currentRow >= 0 && i < currentRow));
              const isCurrent = currentRow >= 0 && i === currentRow;
              return (
                <li
                  key={`${step.at}-${i}`}
                  className="flex items-baseline gap-3"
                  style={{ opacity: isCurrent ? 1 : isDone ? 0.55 : 0.85 }}
                >
                  <span
                    className="shrink-0"
                    style={{
                      fontFamily: MONO,
                      fontSize: 12,
                      color: isCurrent ? TOKENS.espresso : TOKENS.inkFaint,
                      fontWeight: isCurrent ? 700 : 400,
                    }}
                  >
                    {formatTimerClock(step.at)}
                  </span>
                  <span
                    style={{
                      fontFamily: SANS,
                      fontSize: 14,
                      color: TOKENS.ink,
                      fontWeight: isCurrent ? 600 : 400,
                    }}
                  >
                    {t("timer.pourTo", { g: step.totalG })}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
