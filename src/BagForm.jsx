import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "./supabaseClient";
import { TOKENS, SANS, MONO, SERIF, PROCESSES, ROASTS } from "./tokens";
import { dateOrNull, num } from "./brew";
import { t, useLang, presetLabel } from "./i18n";

// The add/edit form for a bag. Deliberately smaller than the brew form: a bag
// only needs what identifies the beans and how much there was — the roast
// date and size are what freshness and remaining weight are derived from.
//
// Saves itself (like BrewForm does) and calls onDone() once the row is written
// so the parent can refresh the list and close the form.

function Field({ label, value, onChange, placeholder, type = "text", inputMode, suffix }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span
        className="text-[10px] tracking-[0.1em] uppercase"
        style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
      >
        {label}
      </span>
      <div className="flex items-baseline gap-1">
        <input
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="bl-input w-full bg-transparent outline-none pb-1.5 text-[14px]"
          style={{
            fontFamily: type === "date" || inputMode ? MONO : SERIF,
            color: TOKENS.ink,
            borderBottom: `1px solid ${TOKENS.rule}`,
          }}
        />
        {suffix && (
          <span style={{ fontFamily: MONO, fontSize: 12, color: TOKENS.inkFaint }}>{suffix}</span>
        )}
      </div>
    </label>
  );
}

function Chip({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="bl-press bl-chip px-3 py-1.5 text-[14px] rounded-full"
      style={{
        fontFamily: SERIF,
        border: `1px solid ${active ? TOKENS.espresso : TOKENS.rule}`,
        background: active ? TOKENS.espressoSoft : "transparent",
        color: active ? TOKENS.espresso : TOKENS.inkFaint,
      }}
    >
      {label}
    </button>
  );
}

export default function BagForm({ bag = null, onDone, onCancel }) {
  useLang();
  const editing = Boolean(bag);
  const [beanName, setBeanName] = useState(bag?.bean_name ?? "");
  const [origin, setOrigin] = useState(bag?.origin ?? "");
  const [process, setProcess] = useState(bag?.process ?? "Washed");
  const [roast, setRoast] = useState(bag?.roast_level ?? "Medium");
  const [roastDate, setRoastDate] = useState(bag?.roast_date ?? "");
  const [size, setSize] = useState(bag?.size_g == null ? "250" : String(bag.size_g));
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const name = beanName.trim();
    const sizeG = num(size);
    if (!name) {
      setError(t("bag.err.name"));
      return;
    }
    if (sizeG == null || sizeG <= 0) {
      setError(t("bag.err.size"));
      return;
    }

    setSaving(true);
    try {
      const fields = {
        bean_name: name,
        origin: origin.trim() || null,
        process: process || null,
        roast_level: roast || null,
        roast_date: dateOrNull(roastDate),
        size_g: sizeG,
      };

      if (editing) {
        const { error: err } = await supabase.from("bags").update(fields).eq("id", bag.id);
        if (err) throw err;
      } else {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();
        if (userError || !user) {
          setError(t("form.err.signedOut"));
          return;
        }
        const { error: err } = await supabase
          .from("bags")
          .insert({ ...fields, user_id: user.id });
        if (err) throw err;
      }

      onDone?.();
    } catch {
      setError(t("bag.err.save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-6 p-5"
      style={{ background: TOKENS.card, border: `1px solid ${TOKENS.rule}` }}
    >
      <div className="mb-5 flex items-center gap-3">
        <span
          className="bl-mark flex h-5 w-5 items-center justify-center text-[10px]"
          style={{ fontFamily: MONO, fontWeight: 600 }}
          aria-hidden="true"
        >
          B
        </span>
        <h3
          className="text-[12px] tracking-[0.14em] uppercase"
          style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.ink }}
        >
          {editing ? t("bag.form.editTitle") : t("bag.add")}
        </h3>
      </div>

      <div className="mb-4">
        <Field
          label={t("field.nameRoaster")}
          value={beanName}
          onChange={setBeanName}
          placeholder="Tim Wendelboe"
        />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-4">
        <Field
          label={t("field.origin")}
          value={origin}
          onChange={setOrigin}
          placeholder={presetLabel("Ethiopia")}
        />
        <Field
          label={t("field.roastDate")}
          type="date"
          value={roastDate}
          onChange={setRoastDate}
        />
      </div>

      <div className="mb-4">
        <span
          className="mb-2 block text-[10px] tracking-[0.1em] uppercase"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {t("field.process")}
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("field.process")}>
          {PROCESSES.map((pr) => (
            <Chip
              key={pr}
              label={presetLabel(pr)}
              active={process === pr}
              onClick={() => setProcess(pr)}
            />
          ))}
        </div>
      </div>

      <div className="mb-4">
        <span
          className="mb-2 block text-[10px] tracking-[0.1em] uppercase"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {t("field.roastLevel")}
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("field.roastLevel")}>
          {ROASTS.map((r) => (
            <Chip
              key={r}
              label={presetLabel(r)}
              active={roast === r}
              onClick={() => setRoast(r)}
            />
          ))}
        </div>
      </div>

      <div className="mb-5">
        <Field
          label={t("bag.size")}
          value={size}
          onChange={setSize}
          inputMode="decimal"
          suffix="g"
          placeholder="250"
        />
      </div>

      {error && (
        <p
          className="mb-3 text-[12px]"
          role="alert"
          style={{ fontFamily: SERIF, color: TOKENS.red }}
        >
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="bl-press bl-solid flex flex-1 items-center justify-center gap-2 rounded-sm py-2.5 text-[12px] tracking-[0.08em] uppercase"
          style={{
            fontFamily: SANS,
            fontWeight: 700,
            background: TOKENS.espresso,
            color: TOKENS.card,
            opacity: saving ? 0.6 : 1,
            cursor: saving ? "default" : "pointer",
          }}
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {saving ? t("bag.saving") : t("bag.save")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="bl-press bl-quiet px-2 py-2 text-[11px] tracking-[0.08em] uppercase"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
        >
          {t("bag.cancel")}
        </button>
      </div>
    </form>
  );
}
