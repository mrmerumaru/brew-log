import React, { useState } from "react";
import { Coffee, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "./supabaseClient";
import { TOKENS, SANS, MONO, SERIF } from "./tokens";
import { t, useLang, presetLabel } from "./i18n";
import { bagFreshness, bagName, bagSummary, sortBags } from "./bagInventory";
import BagForm from "./BagForm";

// The Bags tab: every bag you've logged, what's left in each, and how long
// it's been off roast. The numbers are derived on every render — remaining
// grams from the linked brews (bagSummary) and freshness from the roast date —
// so there is no stored counter to get out of step.

function Band({ mark, title }) {
  return (
    <div className="bl-band -mx-6 px-6 py-2.5 mb-5 flex items-center gap-3">
      <span
        className="bl-mark flex h-5 w-5 items-center justify-center text-[10px]"
        style={{ fontFamily: MONO, fontWeight: 600 }}
        aria-hidden="true"
      >
        {mark}
      </span>
      <h3
        className="text-[12px] tracking-[0.14em] uppercase"
        style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.ink }}
      >
        {title}
      </h3>
    </div>
  );
}

function Figure({ label, value }) {
  return (
    <div>
      <div
        style={{
          fontFamily: MONO,
          fontSize: 10,
          color: TOKENS.inkFaint,
          letterSpacing: "0.1em",
        }}
      >
        {label}
      </div>
      <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, color: TOKENS.caramel }}>
        {value}
      </div>
    </div>
  );
}

function Badge({ children, tone = "quiet" }) {
  const styles = {
    quiet: { color: TOKENS.inkFaint, border: `1px solid ${TOKENS.rule}` },
    good: { color: TOKENS.espresso, background: TOKENS.espressoSoft },
    warn: { color: TOKENS.espresso, background: TOKENS.caramel },
    empty: { color: TOKENS.inkFaint, background: TOKENS.espressoSoft },
  }[tone];

  return (
    <span
      className="rounded-sm px-1.5 py-0.5 text-[10px] tracking-[0.08em] uppercase"
      style={{ fontFamily: MONO, fontWeight: 600, ...styles }}
    >
      {children}
    </span>
  );
}

function dayText(freshness) {
  if (freshness.days === 0) return t("bag.roastedToday");
  if (freshness.days === 1) return t("bag.roastedYesterday");
  return t("bag.roastedDays", { n: freshness.days });
}

function BagCard({
  bag,
  brews,
  onBrew,
  onEdit,
  confirming,
  onAskDelete,
  onCancelDelete,
  onDelete,
  busy,
}) {
  const summary = bagSummary(bag, brews);
  const freshness = bagFreshness(bag.roast_date);
  const name = bagName(bag);
  const meta = [
    bag.origin?.trim(),
    bag.process && presetLabel(bag.process),
    bag.roast_level && presetLabel(bag.roast_level),
  ].filter(Boolean);

  return (
    <article
      className="mb-4 p-4"
      style={{
        background: TOKENS.card,
        border: `1px solid ${TOKENS.rule}`,
        opacity: summary.empty ? 0.78 : 1,
      }}
    >
      <h3
        className="text-[18px] leading-snug [overflow-wrap:anywhere]"
        style={{ fontFamily: SERIF, fontWeight: 600, color: TOKENS.ink }}
      >
        {name}
      </h3>
      {meta.length > 0 && (
        <div
          className="mt-1 text-[10px] tracking-[0.1em] uppercase"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {meta.join(" · ")}
        </div>
      )}

      {/* Days off roast + the freshness/nudge badges. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className="text-[10px] tracking-[0.06em]"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {freshness ? dayText(freshness) : t("bag.noRoastDate")}
        </span>
        {freshness?.state === "resting" && (
          <Badge tone="quiet">{t("bag.state.resting")}</Badge>
        )}
        {freshness?.state === "good" && <Badge tone="good">{t("bag.state.good")}</Badge>}
        {freshness?.state === "past" && <Badge tone="warn">{t("bag.state.past")}</Badge>}
        {summary.empty ? (
          <Badge tone="empty">{t("bag.nudge.empty")}</Badge>
        ) : (
          summary.nearlyEmpty && <Badge tone="warn">{t("bag.nudge.nearlyEmpty")}</Badge>
        )}
      </div>

      {/* Remaining grams, derived from the linked brews' doses. */}
      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <span
            style={{
              fontFamily: MONO,
              fontSize: 14,
              fontWeight: 600,
              color: summary.empty ? TOKENS.inkFaint : TOKENS.espresso,
            }}
          >
            {summary.remainingG} / {summary.sizeG} g
          </span>
          <span style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint }}>
            {t(summary.brewCount === 1 ? "bag.usedOne" : "bag.used", {
              n: summary.brewCount,
              g: summary.usedG,
            })}
          </span>
        </div>
        <div
          className="mb-4 h-[3px] w-full"
          style={{ background: TOKENS.espressoSoft }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={summary.sizeG}
          aria-valuenow={summary.remainingG}
          aria-label={t("bag.aria.progress", { name, g: summary.remainingG })}
        >
          <div
            className="h-full"
            style={{
              width: `${summary.remainingPct}%`,
              background: summary.empty
                ? TOKENS.rule
                : summary.nearlyEmpty
                  ? TOKENS.caramel
                  : TOKENS.espresso,
            }}
          />
        </div>
      </div>

      {confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px]" style={{ fontFamily: SERIF, color: TOKENS.ink }}>
            {t("bag.deleteConfirm")}
          </span>
          <span className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCancelDelete}
              disabled={busy}
              className="bl-press bl-quiet text-[10px] tracking-[0.08em] uppercase"
              style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
            >
              {t("bag.cancel")}
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              className="bl-press bl-danger flex items-center gap-1.5 text-[10px] tracking-[0.08em] uppercase"
              style={{ fontFamily: MONO, fontWeight: 600, color: TOKENS.red }}
            >
              {busy && <Loader2 size={11} className="animate-spin" />}
              {t("bag.delete")}
            </button>
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onBrew(bag)}
            disabled={summary.empty}
            aria-label={t("bag.aria.brew", { name })}
            className="bl-press bl-solid flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[11px] tracking-[0.08em] uppercase"
            style={{
              fontFamily: SANS,
              fontWeight: 700,
              background: TOKENS.espresso,
              color: TOKENS.card,
              opacity: summary.empty ? 0.45 : 1,
              cursor: summary.empty ? "default" : "pointer",
            }}
          >
            <Coffee size={12} />
            {t("bag.brew")}
          </button>
          <span className="flex items-center gap-4">
            <button
              type="button"
              onClick={onEdit}
              aria-label={t("bag.aria.edit", { name })}
              title={t("bag.edit")}
              className="bl-press bl-quiet"
              style={{ color: TOKENS.inkFaint }}
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={onAskDelete}
              aria-label={t("bag.aria.delete", { name })}
              title={t("bag.delete")}
              className="bl-press bl-danger"
              style={{ color: TOKENS.rule }}
            >
              <Trash2 size={14} />
            </button>
          </span>
        </div>
      )}
    </article>
  );
}

export default function Bags({ bags = [], brews = [], isLoading = false, onBrew, onRefresh }) {
  useLang();
  // null = form closed; "new" = adding; a bag object = editing that bag.
  const [form, setForm] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const sorted = sortBags(bags, brews);
  const active = sorted.filter((b) => !bagSummary(b, brews).empty);
  const totalLeft =
    Math.round(active.reduce((sum, b) => sum + bagSummary(b, brews).remainingG, 0) * 10) / 10;

  const removeBag = async (bag) => {
    if (busyId) return;
    setError(null);
    setBusyId(bag.id);
    const { error: err } = await supabase.from("bags").delete().eq("id", bag.id);
    setBusyId(null);
    setConfirmId(null);
    if (err) {
      setError(t("bag.err.delete"));
      return;
    }
    // Refetch brews + bags: the database has already nulled bag_id on any brew
    // that pointed at this bag, so the app's copy needs to catch up too.
    onRefresh?.();
  };

  return (
    <div className="w-full max-w-[480px]">
      <Band mark="B" title={t("bag.title")} />

      {!form && (
        <div className="mb-5 flex items-end justify-between gap-4">
          <div className="flex items-baseline gap-6">
            <Figure label={t("bag.statActive")} value={active.length} />
            <Figure label={t("bag.statLeft")} value={`${totalLeft} g`} />
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirmId(null);
              setForm("new");
            }}
            className="bl-press bl-solid flex items-center gap-1.5 rounded-sm px-3 py-2 text-[11px] tracking-[0.08em] uppercase"
            style={{ fontFamily: SANS, fontWeight: 700, background: TOKENS.espresso, color: TOKENS.card }}
          >
            <Plus size={13} />
            {t("bag.add")}
          </button>
        </div>
      )}

      {form && (
        <BagForm
          key={form === "new" ? "new" : form.id}
          bag={form === "new" ? null : form}
          onCancel={() => setForm(null)}
          onDone={() => {
            setForm(null);
            setConfirmId(null);
            onRefresh?.();
          }}
        />
      )}

      {error && (
        <p
          className="mb-4 text-[12px]"
          role="alert"
          style={{ fontFamily: SERIF, color: TOKENS.red }}
        >
          {error}
        </p>
      )}

      {isLoading ? (
        <p style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint }}>
          {t("app.loading")}
        </p>
      ) : sorted.length === 0 ? (
        !form && (
          <p
            className="text-[14px] leading-relaxed"
            style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
          >
            {t("bag.intro")}
          </p>
        )
      ) : (
        sorted.map((bag) => (
          <BagCard
            key={bag.id}
            bag={bag}
            brews={brews}
            onBrew={(b) => onBrew?.(b)}
            onEdit={() => {
              setError(null);
              setConfirmId(null);
              setForm(bag);
            }}
            confirming={confirmId === bag.id}
            onAskDelete={() => {
              setError(null);
              setConfirmId(bag.id);
            }}
            onCancelDelete={() => setConfirmId(null)}
            onDelete={() => removeBag(bag)}
            busy={busyId === bag.id}
          />
        ))
      )}
    </div>
  );
}
