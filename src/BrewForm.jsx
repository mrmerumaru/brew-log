import React, { useState, useMemo, useRef, useEffect, useId } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Loader2,
  Plus,
  Share2,
  X,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import {
  TOKENS,
  SANS,
  MONO,
  SERIF,
  BEAN_TYPES,
  DRINKS,
  GRIND_UNITS,
  MICRO_ADJUSTMENT_UNITS,
  MILK_TYPES,
  METHODS,
  PROCESSES,
  ROASTS,
  FLAVORS,
  PHOTO_BUCKET,
  THUMB_BUCKET,
} from "./tokens";
import {
  splitSeconds,
  joinSeconds,
  splitHours,
  joinHours,
  usesHourTime,
  outputFieldKey,
  sameMethod,
  componentsFromBrew,
  poursFromBrew,
  poursToPayload,
  pourTotals,
  pourTotal,
  BLANK_POUR,
  MAX_POURS,
  componentsToPayload,
  percentTotal,
  BLANK_COMPONENT,
  MAX_BLEND_COMPONENTS,
  pickCarryForward,
  applyCarriedFields,
  CARRY_KEYS,
  microAdjustmentState,
  microAdjustmentUnitToSave,
  num,
  dateOrNull,
  isObjectUrl,
} from "./brew";
import { bagFieldsFromBag, bagName, bagsWithBeans } from "./bagInventory";
import ShareSheet from "./ShareSheet";
import { APP_ICON } from "./env";
import { compressPhoto, compressThumbnail, isLikelyImage, PhotoRejectedError } from "./image";
import { t, useLang, presetLabel } from "./i18n";
import { errorMessageKey, logError } from "./errors";
import { track } from "./analytics";
import {
  MAX_CUSTOM_FLAVORS,
  addCustom,
  loadCustom,
  removeCustom,
  saveCustom,
} from "./customFlavorTags";

const DEFAULTS = {
  drink: "",
  methodChoice: "Pourover",
  customMethod: "",
  machineBrand: "",
  machineModel: "",
  grinder: "",
  grindSize: "",
  grindUnit: "",
  microAdjustment: "",
  microAdjustmentUnit: "",
  beanName: "",
  beanType: "",
  components: [{ ...BLANK_COMPONENT }, { ...BLANK_COMPONENT }],
  origin: "",
  process: "Washed",
  roast: "Medium",
  roastDate: "",
  // The id of the bag these beans came from, or null. Carried with the bean
  // fields so the next cup defaults to the same bag.
  bagId: null,
  milkBrand: "",
  milkType: "",
  dose: "18",
  water: "290",
  temp: "94",
  timeMin: "2",
  timeSec: "45",
  timeHours: "",
  pours: [{ ...BLANK_POUR }],
  flavors: ["Fruity"],
  rating: 4,
  notes: "",
};

const METHOD_OTHER = "Other";

// `method` is stored as the real value ("Siphon"), never as the literal
// "Other" — so the history filter chips and share cards read naturally. That
// means reloading a brew has to work out whether its method was one of the
// preset chips or something typed by hand.
function splitMethod(method) {
  const value = method ?? "";
  if (!value) return { methodChoice: DEFAULTS.methodChoice, customMethod: "" };
  if (METHODS.includes(value)) return { methodChoice: value, customMethod: "" };
  return { methodChoice: METHOD_OTHER, customMethod: value };
}

// Maps a saved row back onto the form's state shape. Numbers become strings
// because the inputs are text fields, and brew_time_s splits into two boxes
// — or into a single hours box for methods that brew in hours.
function formStateFromBrew(brew) {
  const hourTime = usesHourTime(brew.method);
  return {
    drink: brew.drink ?? "",
    ...splitMethod(brew.method),
    machineBrand: brew.machine_brand ?? "",
    machineModel: brew.machine_model ?? "",
    grinder: brew.grinder ?? "",
    grindSize: brew.grind_size == null ? "" : String(brew.grind_size),
    grindUnit: brew.grind_unit ?? "",
    ...microAdjustmentState(brew),
    beanName: brew.bean_name ?? "",
    beanType: brew.bean_type ?? "",
    components: componentsFromBrew(brew),
    origin: brew.origin ?? "",
    process: brew.process ?? DEFAULTS.process,
    roast: brew.roast_level ?? DEFAULTS.roast,
    roastDate: brew.roast_date ?? "",
    bagId: brew.bag_id ?? null,
    milkBrand: brew.milk_brand ?? "",
    milkType: brew.milk_type ?? "",
    dose: brew.dose_g == null ? "" : String(brew.dose_g),
    water: brew.water_g == null ? "" : String(brew.water_g),
    temp: brew.water_temp_c == null ? "" : String(brew.water_temp_c),
    ...(hourTime
      ? { ...splitHours(brew.brew_time_s), timeMin: "", timeSec: "" }
      : { ...splitSeconds(brew.brew_time_s), timeHours: "" }),
    pours: poursFromBrew(brew),
    flavors: brew.flavor_tags ?? [],
    rating: brew.rating ?? 0,
    notes: brew.notes ?? "",
  };
}

// Carrying a setup forward to a *new* brew: keep method, equipment, beans and
// parameters (the tedious, slow-changing parts) but clear the tasting notes and
// photo, which describe one specific cup and must never be inherited.
function carriedForwardFrom(brew) {
  return {
    ...formStateFromBrew(brew),
    flavors: DEFAULTS.flavors,
    rating: DEFAULTS.rating,
    notes: "",
  };
}

// Pull just the equipment + bean fields out of a form state. Used by the
// "switch method" effect, which has to swap these without touching the
// drink name, brew parameters, milk, or per-cup values.
function carriedFromBrew(brew) {
  if (!brew) {
    return {
      machineBrand: DEFAULTS.machineBrand,
      machineModel: DEFAULTS.machineModel,
      grinder: DEFAULTS.grinder,
      grindSize: DEFAULTS.grindSize,
      grindUnit: DEFAULTS.grindUnit,
      microAdjustment: DEFAULTS.microAdjustment,
      microAdjustmentUnit: DEFAULTS.microAdjustmentUnit,
      beanName: DEFAULTS.beanName,
      beanType: DEFAULTS.beanType,
      components: DEFAULTS.components,
      origin: DEFAULTS.origin,
      process: DEFAULTS.process,
      roast: DEFAULTS.roast,
      bagId: DEFAULTS.bagId,
    };
  }
  const full = carriedForwardFrom(brew);
  const out = {};
  for (const k of CARRY_KEYS) out[k] = full[k];
  return out;
}

// A ruled band with a lettered mark, the way a printed form divides itself.
// The letters run A-G in the order you page through, so they read as a
// sequence rather than matching some other numbering.
function StepLabel({ mark, title, done }) {
  return (
    <div className="bl-band -mx-6 px-6 py-2.5 mb-5 flex items-center gap-3">
      <span
        className={`bl-mark${done ? " bl-mark-set" : ""} flex items-center justify-center w-5 h-5 text-[10px]`}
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
      {done && <Check size={12} strokeWidth={2.5} color={TOKENS.espresso} className="ml-auto" />}
    </div>
  );
}

// Short names for the progress dots. Keys, not words — the section headings
// further down use the fuller names (Parameters vs Brew).
const STEPS = ["nav.drink", "nav.beans", "nav.equipment", "nav.brew", "nav.taste"];

// Tappable, so editing one field on a saved brew doesn't mean paging through
// the whole form to reach it.
function StepNav({ step, onGo }) {
  return (
    <div className="px-6 pt-5 flex items-center gap-2">
      {STEPS.map((key, i) => {
        const active = i === step;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onGo(i)}
            aria-label={t("form.nav.step", { n: i + 1, name: t(key) })}
            aria-current={active ? "step" : undefined}
            className="bl-press bl-quiet flex-1 flex flex-col items-center gap-1.5 pb-1"
          >
            <span
              className="w-full"
              style={{
                height: 2,
                background: i <= step ? TOKENS.espresso : TOKENS.rule,
              }}
            />
            <span
              className="text-[10px] uppercase tracking-[0.08em] truncate w-full text-center"
              style={{
                fontFamily: MONO,
                fontWeight: active ? 700 : 400,
                color: active ? TOKENS.espresso : TOKENS.inkFaint,
              }}
            >
              {t(key)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Chip({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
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

// A custom tag chip — same look as Chip, plus a small × that lets the user
// remove the tag from their saved list. The × sits inside the chip but stops
// the click from toggling selection, so you don't accidentally delete a tag
// you wanted to keep.
function CustomChip({ label, active, onClick, onRemove }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full"
      style={{
        fontFamily: SERIF,
        border: `1px solid ${active ? TOKENS.espresso : TOKENS.rule}`,
        background: active ? TOKENS.espressoSoft : "transparent",
        color: active ? TOKENS.espresso : TOKENS.inkFaint,
        paddingLeft: 12,
        paddingRight: 4,
        paddingTop: 6,
        paddingBottom: 6,
      }}
    >
      <button
        type="button"
        onClick={onClick}
        className="bl-press text-[14px]"
        aria-label={t("form.aria.toggleCustomTag", { label })}
      >
        {label}
      </button>
      <button
        type="button"
        onClick={onRemove}
        className="bl-press rounded-full p-0.5"
        aria-label={t("form.aria.removeCustomTag", { label })}
        title={t("form.removeTag")}
        style={{ color: TOKENS.inkFaint }}
      >
        <X size={11} />
      </button>
    </span>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  mono,
  suffix,
  suggestions,
  type = "text",
  // "numeric" / "decimal" make phones open a number pad instead of the full
  // keyboard — no layout switching to reach digits or a decimal point.
  inputMode,
  // For fields with no visible label, so the input still has an accessible name.
  ariaLabel,
}) {
  // A native <datalist> gives autocomplete without a custom dropdown, and still
  // lets you type a value that isn't in the list.
  const listId = useId();
  const hasSuggestions = suggestions?.length > 0;

  return (
    <label className="flex flex-col gap-1.5">
      <span
        className="text-[10px] tracking-[0.1em] uppercase"
        style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
      >
        {/* A blank label still has to occupy a line, or this field's input sits
            higher than its labelled neighbours. A plain space collapses to zero
            height; a non-breaking one doesn't. */}
        {typeof label === "string" && label.trim() ? label : " "}
      </span>
      <div className="flex items-baseline gap-1">
        <input
          type={type}
          inputMode={inputMode}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          list={hasSuggestions ? listId : undefined}
          className="bl-input w-full bg-transparent outline-none pb-1.5 text-[14px]"
          style={{
            // Date inputs render their own picker UI; mono keeps the digits
            // aligned with the other numeric fields.
            fontFamily: mono || type === "date" ? MONO : SERIF,
            color: TOKENS.ink,
            borderBottom: `1px solid ${TOKENS.rule}`,
          }}
        />
        {suffix && (
          <span style={{ fontFamily: MONO, fontSize: 12, color: TOKENS.inkFaint }}>
            {suffix}
          </span>
        )}
      </div>
      {hasSuggestions && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </label>
  );
}

function Divider() {
  return <div className="my-7" style={{ borderTop: `1px dashed ${TOKENS.rule}` }} />;
}

// `brew` null = logging a new brew. `brew` set = editing that saved row.
// App gives this component a key tied to the brew id, so switching between
// modes remounts it and these initial values are re-read.
export default function BrewForm({
  brew = null,
  initialPhotoUrl = null,
  // Full list of past brews, newest-first. The form looks up the carry-
  // forward source itself, so when the user changes the method on step 1
  // the equipment + bean fields re-derive from the most recent brew with
  // that method. Pass `[]` when there's no history yet.
  pastBrews = [],
  // Every bag the user has logged (from the bags table). The Beans step's
  // "From a bag" picker offers the ones with beans left, and picking one
  // copies its fields onto the brew and links the two rows.
  bags = [],
  // Set when the user taps "Brew" on a bag in the Bags tab: a new brew whose
  // equipment still carries forward from history but whose bean fields and
  // bag link come from this bag.
  presetBag = null,
  // When the user clicks "repeat" on a history row, the form should pin
  // its values to that specific row rather than re-derive from the most
  // recent brew of the chosen method. Pass that row here.
  repeatFrom = null,
  // True when the user explicitly picked a row from history to repeat
  // (rather than landing here for a brand-new brew) — only changes what
  // the banner says. Belt-and-suspenders alongside `repeatFrom`.
  repeating = false,
  suggestions = {},
  onSaved,
  onExitEdit,
}) {
  // Subscribing to the language re-renders the form on a switch; every label
  // below goes through t() at render time.
  useLang();
  const isEditing = Boolean(brew);
  const bagList = Array.isArray(bags) ? bags : [];
  const bagIds = new Set(bagList.map((b) => b.id));
  // For a new brew the user hasn't picked a method yet, so seed the
  // carry-forward with the most recent brew of any method. The form then
  // re-derives equipment + beans whenever the method actually changes.
  // When repeating from history, pin to that exact row instead.
  const baseInit = isEditing
    ? formStateFromBrew(brew)
    : repeatFrom
      ? carriedForwardFrom(repeatFrom)
      : (() => {
          const seed = pickCarryForward(pastBrews, pastBrews[0]?.method);
          return seed ? carriedForwardFrom(seed) : DEFAULTS;
        })();
  // A bag link is only valid while the bag still exists: a deleted bag leaves
  // its old id on rows carried forward from history, and writing that id back
  // would trip the foreign key. "Brew" from a bag overrides the bean fields
  // (and the link) for this brand-new brew only; editing/repeating keeps the
  // row's own values.
  const init = {
    ...baseInit,
    bagId: baseInit.bagId && bagIds.has(baseInit.bagId) ? baseInit.bagId : null,
    ...(!isEditing && !repeatFrom && presetBag && bagIds.has(presetBag.id)
      ? { bagId: presetBag.id, ...bagFieldsFromBag(presetBag) }
      : {}),
  };

  const [drink, setDrink] = useState(init.drink);
  const [methodChoice, setMethodChoice] = useState(init.methodChoice);
  const [customMethod, setCustomMethod] = useState(init.customMethod);
  const [machineBrand, setMachineBrand] = useState(init.machineBrand);
  const [machineModel, setMachineModel] = useState(init.machineModel);
  const [grinder, setGrinder] = useState(init.grinder);
  const [grindSize, setGrindSize] = useState(init.grindSize);
  const [grindUnit, setGrindUnit] = useState(init.grindUnit);
  const [microAdjustment, setMicroAdjustment] = useState(init.microAdjustment);
  const [microAdjustmentUnit, setMicroAdjustmentUnit] = useState(
    init.microAdjustmentUnit,
  );
  const [beanName, setBeanName] = useState(init.beanName);
  const [beanType, setBeanType] = useState(init.beanType);
  const [components, setComponents] = useState(init.components);
  const [origin, setOrigin] = useState(init.origin);
  const [process, setProcess] = useState(init.process);
  const [roast, setRoast] = useState(init.roast);
  const [roastDate, setRoastDate] = useState(init.roastDate);
  const [bagId, setBagId] = useState(init.bagId);
  const [milkBrand, setMilkBrand] = useState(init.milkBrand);
  const [milkType, setMilkType] = useState(init.milkType);
  const [dose, setDose] = useState(init.dose);
  const [water, setWater] = useState(init.water);
  const [temp, setTemp] = useState(init.temp);
  const [timeMin, setTimeMin] = useState(init.timeMin);
  const [timeSec, setTimeSec] = useState(init.timeSec);
  const [timeHours, setTimeHours] = useState(init.timeHours);
  const [pours, setPours] = useState(init.pours);
  const [flavors, setFlavors] = useState(init.flavors);
  // Tags you've added yourself, kept in localStorage so they appear next brew too.
  // Built-in FLAVORS stays as the always-present baseline above this row.
  const [customFlavors, setCustomFlavors] = useState(() => loadCustom());
  const [newFlavor, setNewFlavor] = useState("");
  const [flavorError, setFlavorError] = useState(null);
  const [rating, setRating] = useState(init.rating);
  const [notes, setNotes] = useState(init.notes);

  // In edit mode this starts as a signed URL from Storage; it only becomes a
  // blob: URL if a replacement file is picked. isObjectUrl keeps the two apart
  // so we never try to revoke a remote URL.
  const [photo, setPhoto] = useState(initialPhotoUrl);
  const [photoFile, setPhotoFile] = useState(null); // the actual File, needed to upload
  // The encoded JPEG, prepared as soon as the photo is picked rather than at
  // save time. Preparing early is what lets a bad photo be reported while the
  // user is still looking at the picker, instead of after the brew is written.
  const [prepared, setPrepared] = useState(null); // { blob, ext, contentType, note }
  // Why the last pick will not be stored. Kept apart from `error` so saving
  // cannot wipe it: a brew that saves without its photo must say so.
  const [photoIssue, setPhotoIssue] = useState(null); // rejection code
  const prepareRef = useRef(null); // in-flight compressPhoto promise
  const pickSeq = useRef(0); // guards against a stale pick landing late
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  // The brew most recently saved from this form, kept so the share button can
  // act on it after the fields have been cleared. { row, photoBlob }
  const [lastSaved, setLastSaved] = useState(null);
  const [sharing, setSharing] = useState(false);
  // Whether the fields on screen came from a previous brew rather than being
  // typed fresh — drives the "carried over" banner.
  const [carried, setCarried] = useState(
    !isEditing && (Boolean(repeatFrom) || pastBrews.length > 0),
  );
  // Goes false after a save: from then on the values on screen came from the
  // brew just logged, not from the one picked out of history.
  const [fromRepeat, setFromRepeat] = useState(!isEditing && repeating);

  const fileInputRef = useRef(null);
  const savedTimerRef = useRef(null);

  // The currently-derived "method" string the form is showing. Same shape
  // as the `method` value computed later in the component body. When this
  // changes (user picks a different method on step 1, or types a custom
  // method), look up the most recent brew with that method and swap the
  // equipment + bean fields. Skip on first mount (state already holds
  // the seeded values) and when editing an existing brew (the row is the
  // source of truth).
  const methodForCarry = (methodChoice === METHOD_OTHER
    ? customMethod.trim() || METHOD_OTHER
    : methodChoice);
  // Map of "carry key" -> "setter that updates that key". Kept as a ref so
  // the effect doesn't have to re-bind when any setter changes identity.
  //
  // Keyed by the carry key itself, not by a computed "set<Name>" name. A
  // computed lookup silently resolves to undefined for any key without a
  // setter, and calling it throws "is not a function" — which blanks the
  // whole form the moment the user switches method.
  const settersRef = useRef({});
  settersRef.current = {
    machineBrand: setMachineBrand,
    machineModel: setMachineModel,
    grinder: setGrinder,
    grindSize: setGrindSize,
    grindUnit: setGrindUnit,
    microAdjustment: setMicroAdjustment,
    microAdjustmentUnit: setMicroAdjustmentUnit,
    beanName: setBeanName,
    beanType: setBeanType,
    components: setComponents,
    origin: setOrigin,
    process: setProcess,
    roast: setRoast,
    // Sanitised on the way in: a carried-forward brew can point at a bag the
    // user has since deleted.
    bagId: (v) => setBagId(v && bagIds.has(v) ? v : null),
  };
  const pastBrewsRef = useRef(pastBrews);
  pastBrewsRef.current = pastBrews;
  // Track the method we last re-derived for, so we don't re-derive on
  // initial render (the seed in `init` already did that work).
  const prevMethodRef = useRef(methodForCarry);
  useEffect(() => {
    if (isEditing || repeating) return;
    if (prevMethodRef.current === methodForCarry) return;
    const nowHour = usesHourTime(methodForCarry);
    prevMethodRef.current = methodForCarry;
    const source = pickCarryForward(pastBrewsRef.current, methodForCarry);
    // If the helper fell back to a brew whose method doesn't match the
    // one the user just picked (they're switching to a method they've
    // never brewed), clear the equipment + bean fields so they don't
    // carry over a different method's gear and beans.
    const matched = Boolean(source) && sameMethod(source.method, methodForCarry);
    const carried = matched ? carriedFromBrew(source) : carriedFromBrew(null);
    const missing = applyCarriedFields(carried, settersRef.current);
    if (missing.length) {
      // A carry key without a setter would silently leave the old value on
      // screen. Name the keys so it's obvious what needs wiring up.
      console.error("Carry-forward has no setter for:", missing.join(", "));
    }
    // Brew time belongs to the method, not the cup: a cold brew is 12h, a
    // pourover is 2:45. So the time follows the carry-forward source too,
    // and its unit changes with the method. Without a source there's
    // nothing sensible to carry — a 2:45 pourover is not a cold brew.
    const sourceSeconds = matched ? (source.brew_time_s ?? null) : null;
    if (nowHour) {
      setTimeHours(sourceSeconds == null ? "" : splitHours(sourceSeconds).timeHours);
      setTimeMin("");
      setTimeSec("");
    } else {
      const split = splitSeconds(sourceSeconds);
      setTimeMin(split.timeMin);
      setTimeSec(split.timeSec);
      setTimeHours("");
    }
    setCarried(matched);
    // We intentionally don't depend on pastBrews. After a save the new
    // row gets prepended to the list, but a re-derivation against the
    // freshly-saved brew would wipe whatever the user is currently
    // typing on the next brew form. The ref reads the latest list
    // without triggering the effect.
  }, [methodForCarry, isEditing, repeating]);

  // Your own drinks first (most recent first, from suggestionsFrom), then the
  // starter list for anything you haven't logged yet.
  const drinkSuggestions = useMemo(() => {
    const mine = suggestions.drink ?? [];
    const seen = new Set(mine.map((d) => d.toLowerCase()));
    return [...mine, ...DRINKS.filter((d) => !seen.has(d.toLowerCase()))];
  }, [suggestions.drink]);

  const isBlend = beanType === "Blend";

  // Bags offered in the Beans step picker: anything with beans left, plus the
  // currently linked bag even if it's now empty so the selection stays visible.
  const selectedBag = bagList.find((b) => b.id === bagId) ?? null;
  const withBeans = bagsWithBeans(bagList, pastBrews);
  const pickableBags =
    selectedBag && !withBeans.some((b) => b.id === selectedBag.id)
      ? [selectedBag, ...withBeans]
      : withBeans;

  // Picking a bag copies its bean fields onto the form; tapping the active
  // chip only unlinks (the typed fields stay). Blends never reach this because
  // the picker is hidden while Blend is selected.
  const chooseBag = (bag) => {
    if (!bag) {
      setBagId(null);
      return;
    }
    setBagId(bag.id);
    const f = bagFieldsFromBag(bag);
    setBeanName(f.beanName);
    setOrigin(f.origin);
    setProcess(f.process);
    setRoast(f.roast);
    setRoastDate(f.roastDate);
  };
  const blendTotal = percentTotal(components);
  // At least one component actually identified, for the step's done tick.
  const blendNamed = components.some((c) => c.origin?.trim() || c.name?.trim());

  const updateComponent = (index, key, value) =>
    setComponents((prev) => prev.map((c, i) => (i === index ? { ...c, [key]: value } : c)));

  const addComponent = () =>
    setComponents((prev) =>
      prev.length >= MAX_BLEND_COMPONENTS ? prev : [...prev, { ...BLANK_COMPONENT }],
    );

  // Two is the floor — a blend of one is a single origin, and the remove
  // buttons are hidden at that point.
  const removeComponent = (index) =>
    setComponents((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)));

  // Which page of the form is showing. `direction` only drives the slide
  // animation — forwards enters from the right, back from the left.
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);

  const goToStep = (next) => {
    const target = Math.max(0, Math.min(STEPS.length - 1, next));
    if (target === step) return;
    setDirection(target > step ? 1 : -1);
    setStep(target);
  };

  const isOtherMethod = methodChoice === METHOD_OTHER;
  // What actually gets saved. Falls back to "Other" so picking the chip and
  // typing nothing still records something rather than an empty method.
  const method = isOtherMethod ? customMethod.trim() || METHOD_OTHER : methodChoice;

  // The pour schedule is a pourover concept; other methods don't show it.
  // Must stay below `method` — reading a const before its declaration throws
  // "Cannot access 'method' before initialization" on every render, which with
  // no error boundary unmounts the whole app and leaves a blank page.
  const isPourover = method === "Pourover";
  // Cold brews steep for 12-18 hours, which is unusable in a
  // minutes/seconds pair — those methods get a single hours field instead.
  const isHourTime = usesHourTime(method);
  const pourRunningTotals = pourTotals(pours);
  const poursWater = pourTotal(pours);

  const updatePour = (index, key, value) =>
    setPours((prev) => prev.map((p, i) => (i === index ? { ...p, [key]: value } : p)));

  const addPour = () =>
    setPours((prev) => (prev.length >= MAX_POURS ? prev : [...prev, { ...BLANK_POUR }]));

  // Pour 1 can't be removed — a pourover has at least one pour.
  const removePour = (index) =>
    setPours((prev) => (index === 0 ? prev : prev.filter((_, i) => i !== index)));

  // Only the hand-typed methods — the preset ones already have their own chips.
  const customMethodSuggestions = useMemo(
    () => (suggestions.method ?? []).filter((m) => !METHODS.includes(m)),
    [suggestions.method],
  );

  const grindUnitSuggestions = useMemo(() => {
    const mine = suggestions.grindUnit ?? [];
    const seen = new Set(mine.map((u) => u.toLowerCase()));
    return [...mine, ...GRIND_UNITS.filter((u) => !seen.has(u.toLowerCase()))];
  }, [suggestions.grindUnit]);

  const microAdjustmentUnitSuggestions = useMemo(() => {
    const mine = suggestions.microAdjustmentUnit ?? [];
    const seen = new Set(mine.map((u) => u.toLowerCase()));
    return [
      ...mine,
      ...MICRO_ADJUSTMENT_UNITS.filter((u) => !seen.has(u.toLowerCase())),
    ];
  }, [suggestions.microAdjustmentUnit]);

  const milkTypeSuggestions = useMemo(() => {
    const mine = suggestions.milkType ?? [];
    const seen = new Set(mine.map((d) => d.toLowerCase()));
    return [...mine, ...MILK_TYPES.filter((d) => !seen.has(d.toLowerCase()))];
  }, [suggestions.milkType]);

  const ratio = useMemo(() => {
    const d = parseFloat(dose);
    const w = parseFloat(water);
    if (!d || !w) return "—";
    return `1 : ${(w / d).toFixed(1)}`;
  }, [dose, water]);

  // Object URLs leak until revoked; release the previous one whenever the photo
  // changes or the form unmounts.
  useEffect(() => {
    return () => {
      if (isObjectUrl(photo)) URL.revokeObjectURL(photo);
    };
  }, [photo]);

  // Kept separate from the photo cleanup above: saving clears the photo, and a
  // shared cleanup would cancel the "Saved ✓" timer the moment it was set.
  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const toggleFlavor = (f) =>
    setFlavors((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));

  const submitCustomFlavor = () => {
    const result = addCustom(customFlavors, newFlavor);
    if (!result.added) {
      // Map the helper's reasons to a single short message.
      const messages = {
        builtin: t("form.tag.builtin"),
        duplicate: t("form.tag.duplicate"),
        cap: t("form.tag.cap", { n: MAX_CUSTOM_FLAVORS }),
        invalid: t("form.tag.invalid"),
      };
      setFlavorError(messages[result.reason] ?? t("form.tag.failed"));
      return;
    }
    setCustomFlavors(result.list);
    saveCustom(result.list);
    // Auto-select the brand-new tag so the user sees the effect immediately.
    const justAdded = result.list[result.list.length - 1];
    setFlavors((prev) => (prev.includes(justAdded) ? prev : [...prev, justAdded]));
    setNewFlavor("");
    setFlavorError(null);
  };

  // Deleting a custom tag also drops it from the current selection, otherwise
  // the user sees a chip disappear while a "checked" value silently lingers.
  const deleteCustomFlavor = (tag) => {
    const next = removeCustom(customFlavors, tag);
    setCustomFlavors(next);
    saveCustom(next);
    setFlavors((prev) => prev.filter((f) => f.toLowerCase() !== tag.toLowerCase()));
  };

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // The accept attribute is a hint, not a control — a renamed file still
    // arrives here. Refuse anything that does not even declare itself as an
    // image, so the preview and the encoder never see it.
    if (!isLikelyImage(file)) {
      e.target.value = "";
      setPrepared(null);
      setPhotoIssue("not_an_image");
      setError(t("form.err.photoType"));
      return;
    }

    if (isObjectUrl(photo)) URL.revokeObjectURL(photo);
    setPhoto(URL.createObjectURL(file));
    setPhotoFile(file); // the preview URL can't be uploaded — keep the File too
    setPhotoIssue(null);
    setPrepared(null);
    setError(null);

    // Encode now, so a format this browser cannot read is reported here —
    // next to the picker the user just used — rather than discovered after the
    // brew row is already written.
    const mine = ++pickSeq.current;
    const job = compressPhoto(file);
    prepareRef.current = job;
    setPreparing(true);
    try {
      const result = await job;
      if (mine !== pickSeq.current) return; // a newer pick won
      setPrepared(result);
    } catch (err) {
      if (mine !== pickSeq.current) return;
      if (err instanceof PhotoRejectedError) {
        setPhotoIssue(err.code);
        console.info("Photo refused:", err.code);
      } else {
        setPhotoIssue("unknown");
        logError("brew.photoPrepare", err);
      }
    } finally {
      if (mine === pickSeq.current) setPreparing(false);
    }
  };

  const applyFields = (s) => {
    setDrink(s.drink);
    setMethodChoice(s.methodChoice);
    setCustomMethod(s.customMethod);
    setMachineBrand(s.machineBrand);
    setMachineModel(s.machineModel);
    setGrinder(s.grinder);
    setGrindSize(s.grindSize);
    setGrindUnit(s.grindUnit);
    setMicroAdjustment(s.microAdjustment);
    setMicroAdjustmentUnit(s.microAdjustmentUnit);
    setBeanName(s.beanName);
    setBeanType(s.beanType);
    setComponents(s.components);
    setOrigin(s.origin);
    setProcess(s.process);
    setRoast(s.roast);
    setRoastDate(s.roastDate);
    setBagId(s.bagId && bagIds.has(s.bagId) ? s.bagId : null);
    setMilkBrand(s.milkBrand);
    setMilkType(s.milkType);
    setDose(s.dose);
    setWater(s.water);
    setTemp(s.temp);
    setTimeMin(s.timeMin);
    setTimeSec(s.timeSec);
    setTimeHours(s.timeHours);
    setPours(s.pours);
    setFlavors(s.flavors);
    setRating(s.rating);
    setNotes(s.notes);
  };

  const clearPhoto = () => {
    if (isObjectUrl(photo)) URL.revokeObjectURL(photo);
    setPhoto(null);
    setPhotoFile(null);
    setPrepared(null);
    setPhotoIssue(null);
    prepareRef.current = null;
    pickSeq.current += 1; // orphan any in-flight encode
    setPreparing(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // After saving, keep the setup on screen for the next cup rather than wiping
  // it — same equipment and beans is the common case, a different one is not.
  const resetAfterSave = (row, keepIssue = null) => {
    applyFields(carriedForwardFrom(row));
    // clearPhoto() would also drop the reason the photo was not stored. That
    // reason is the one thing worth keeping: the user has just been told
    // "Saved" and needs to know the photo is not in the brew they saved.
    const issue = keepIssue ?? photoIssue;
    clearPhoto();
    if (issue) setPhotoIssue(issue);
    setCarried(true);
    setFromRepeat(false);
  };

  const startBlank = () => {
    applyFields(DEFAULTS);
    clearPhoto();
    setCarried(false);
    setFromRepeat(false);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        setError(t("form.err.signedOut"));
        return;
      }

      // Same column values either way; only user_id differs, and an edit must
      // never reassign ownership.
      const fields = {
        drink,
        method,
        machine_brand: machineBrand,
        machine_model: machineModel,
        grinder,
        grind_size: num(grindSize),
        grind_unit: grindUnit,
        // Optional: null when the user leaves it blank, so "no micro-adjustment
        // on this grinder" stays distinguishable from "adjusted by zero".
        micro_adjustment: num(microAdjustment),
        // "clicks" is the default unit, applied only when there is a value.
        micro_adjustment_unit: microAdjustmentUnitToSave(
          microAdjustmentUnit,
          microAdjustment,
        ),
        // null rather than "" so "not recorded" stays distinguishable.
        bean_type: beanType || null,
        // The roastery applies to the whole bag, blend or not, so bean_name is
        // always kept. Only origin and process are per-component in a blend,
        // and those are cleared so the two representations can never hold
        // contradictory versions of the same beans.
        bean_name: beanName,
        origin: isBlend ? null : origin,
        process: isBlend ? null : process,
        blend_components: isBlend ? componentsToPayload(components) : null,
        roast_level: roast,
        roast_date: dateOrNull(roastDate),
        // Bags describe single-bean fields only; a blend keeps its components
        // and drops the link. Unknown ids (a bag deleted in another tab) are
        // written as null rather than failing the foreign key.
        bag_id: !isBlend && bagId && bagIds.has(bagId) ? bagId : null,
        milk_brand: milkBrand,
        milk_type: milkType,
        dose_g: num(dose),
        water_g: num(water),
        water_temp_c: num(temp),
        // Cold brews are logged in hours; everything else in minutes and
        // seconds. Both land in the same seconds column.
        brew_time_s: isHourTime ? joinHours(timeHours) : joinSeconds(timeMin, timeSec),
        // Only pourover has a schedule; every other method stores null.
        pours: isPourover ? poursToPayload(pours) : null,
        flavor_tags: flavors,
        rating,
        notes,
      };

      const { data: row, error: writeError } = isEditing
        ? await supabase.from("brews").update(fields).eq("id", brew.id).select().single()
        : await supabase
            .from("brews")
            .insert({ user_id: user.id, ...fields })
            .select()
            .single();

      if (writeError) {
        logError("brew.save", writeError);
        setError(t(errorMessageKey(writeError)));
        return;
      }

      const verb = isEditing ? t("form.changesSaved") : t("form.brewSaved");
      // Hoisted so the share sheet can reuse the blob that was actually
      // uploaded, rather than re-encoding the original.
      let uploaded = null;
      // Survives resetAfterSave() so the saved screen can explain the gap.
      let photoIssueForSaved = null;

      if (photoFile) {
        // Resize before upload — originals are 3-5 MB and would fill the free
        // storage tier within a couple of hundred photos. What comes back is
        // always a JPEG this app encoded itself, so the user's filename
        // extension, MIME type and EXIF block never reach the bucket. A format
        // this browser cannot decode (HEIC on Chrome, typically) is refused
        // with a message: the brew still saves, without the photo.
        //
        // The encode normally already ran at pick time; this only waits for a
        // still-running one, or redoes it for a photo carried in from an edit.
        try {
          uploaded = prepared ?? (prepareRef.current ? await prepareRef.current : null);
          if (!uploaded) uploaded = await compressPhoto(photoFile);
          setPrepared(uploaded);
          setPhotoIssue(null);
        } catch (err) {
          const code = err instanceof PhotoRejectedError ? err.code : "unknown";
          setPhotoIssue(code);
          photoIssueForSaved = code;
          // The persistent notice under the picker explains this and survives
          // the save; a second paragraph here would just repeat it.
          if (err instanceof PhotoRejectedError) {
            console.info("Photo upload refused:", code);
          } else {
            logError("brew.photoPrepare", err);
          }
        }
      }

      if (uploaded) {
        console.info("Photo upload:", uploaded.note ?? "prepared");

        // Extension and content type are fixed by image.js — they describe the
        // bytes it produced, not the name the file arrived under.
        const path = `${user.id}/${row.id}.${uploaded.ext}`;
        const { error: uploadError } = await supabase.storage
          .from(PHOTO_BUCKET)
          // upsert so replacing a photo on an existing brew overwrites cleanly
          // instead of failing on a name that already exists.
          .upload(path, uploaded.blob, {
            contentType: uploaded.contentType,
            upsert: true,
          });

        if (uploadError) {
          // The brew row is already written — say so rather than implying total failure.
          logError("brew.photoUpload", uploadError);
          setError(t("form.err.photoUpload", { verb, msg: t(errorMessageKey(uploadError)) }));
          onSaved?.();
          return;
        }

        // A replacement with a different extension lands at a new path, leaving
        // the old file orphaned in the bucket. Clean it up (best effort).
        const previousPath = isEditing ? brew.photo_path : null;
        if (previousPath && previousPath !== path) {
          await supabase.storage.from(PHOTO_BUCKET).remove([previousPath]);
        }

        if (path !== row.photo_path) {
          const { error: pathError } = await supabase
            .from("brews")
            .update({ photo_path: path })
            .eq("id", row.id);

          if (pathError) {
            logError("brew.photoLink", pathError);
            setError(t("form.err.photoLink", { verb, msg: t(errorMessageKey(pathError)) }));
            onSaved?.();
            return;
          }
        }

        // Thumbnail goes into its own private bucket and is what History
        // fetches via signed URL. Best-effort, not on the success path: a thumb
        // failure shouldn't lose the brew — the History view will simply
        // show the no-photo state until the brew is edited again.
        // Derived from the JPEG we just encoded, not from the original: the
        // original can be 50 MP and decoding it a second time is what makes
        // phones run out of memory for the canvas.
        let thumb = null;
        try {
          thumb = await compressThumbnail(uploaded.blob);
        } catch (err) {
          // The full photo is already stored; a refused thumbnail just leaves
          // History in its no-thumbnail state.
          console.info("Thumb refused:", err?.code ?? err?.message);
        }
        console.info("Thumb upload:", thumb?.note ?? "no result");
        if (thumb) {
          const thumbPath = `${user.id}/${row.id}.thumb.jpg`;
          const { error: thumbError } = await supabase.storage
            .from(THUMB_BUCKET)
            .upload(thumbPath, thumb.blob, {
              contentType: thumb.contentType,
              upsert: true,
            });

          if (thumbError) {
            // Original saved fine — just say so.
            logError("brew.thumbUpload", thumbError);
            setError(t("form.err.thumb", { verb, msg: t(errorMessageKey(thumbError)) }));
          } else {
            const previousThumbPath = isEditing ? brew.thumb_path : null;
            if (previousThumbPath && previousThumbPath !== thumbPath) {
              await supabase.storage.from(THUMB_BUCKET).remove([previousThumbPath]);
            }
            if (thumbPath !== row.thumb_path) {
              const { error: thumbPathError } = await supabase
                .from("brews")
                .update({ thumb_path: thumbPath })
                .eq("id", row.id);

              if (thumbPathError) {
                logError("brew.thumbLink", thumbPathError);
                setError(t("form.err.thumbLink", { verb, msg: t(errorMessageKey(thumbPathError)) }));
              }
            }
          }
        }
      }

      onSaved?.();

      // Funnel: one event per new brew, never per edit. `first` is what tells
      // a visitor who logged a cup apart from a regular — it drives the
      // "first save" step of the visit → save → share funnel.
      if (!isEditing) {
        track("brew_saved", {
          first: (pastBrews?.length ?? 0) === 0,
          hasPhoto: Boolean(uploaded),
        });
      }

      if (isEditing) {
        // Nothing to reset — hand the user back to the list they came from.
        onExitEdit?.();
        return;
      }

      // Captured before resetForm clears the fields, so Share can still act on
      // this brew once the form is blank again.
      setLastSaved({ row, photoBlob: uploaded?.blob ?? photoFile });
      setSaved(true);
      resetAfterSave(row, photoIssueForSaved);
      savedTimerRef.current = setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      logError("brew.save.thrown", err);
      setError(t("form.err.save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="bl-paper w-full max-w-[480px] rounded-sm"
      style={{
        background: TOKENS.card,
        border: `1px solid ${TOKENS.rule}`,
        boxShadow: "0 1px 2px rgba(32,29,26,0.04)",
      }}
    >
      {/* Header */}
      <div
        className="px-6 pt-6 pb-5 flex items-center justify-between"
        style={{ borderBottom: `2px solid ${TOKENS.caramel}` }}
      >
        <div className="flex items-center gap-2">
          <img
            src={APP_ICON}
            alt=""
            width={22}
            height={22}
            className="rounded-[5px] shrink-0"
          />
          <span
            className="text-[16px]"
            style={{
              fontFamily: SANS,
              fontWeight: 700,
              color: TOKENS.ink,
              letterSpacing: "0.01em",
            }}
          >
            {isEditing ? t("form.editBrew") : "Brew Log"}
          </span>
        </div>
        <div className="text-right">
          <div
            style={{
              fontFamily: MONO,
              fontSize: 10,
              color: TOKENS.inkFaint,
              letterSpacing: "0.08em",
            }}
          >
            {t("form.ratio")}
          </div>
          <div
            style={{ fontFamily: MONO, fontSize: 16, fontWeight: 600, color: TOKENS.caramel }}
          >
            {ratio}
          </div>
        </div>
      </div>

      {carried && !isEditing && (
        <div
          className="px-6 py-2.5 flex items-center justify-between gap-3"
          style={{ background: TOKENS.espressoSoft, borderBottom: `1px solid ${TOKENS.rule}` }}
        >
          <span style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.espresso, letterSpacing: "0.08em" }}>
            {fromRepeat ? t("form.brewingAgain") : t("form.setupCarried")}
          </span>
          <button
            type="button"
            onClick={startBlank}
            className="bl-press bl-quiet text-[10px] uppercase tracking-[0.08em]"
            style={{ fontFamily: MONO, color: TOKENS.espresso, textDecoration: "underline" }}
          >
            {t("form.startBlank")}
          </button>
        </div>
      )}

      <StepNav step={step} onGo={goToStep} />

      {/* One step at a time. Every field is controlled by this component,
          so unmounting a step keeps its values — and remounting is what
          replays the slide animation. */}
      <div key={step} className={direction >= 0 ? "step-in-fwd" : "step-in-back"}>
        <div className="px-6 py-6">
        {step === 0 && (
          <>
  {/* 01 Drink */}
          <StepLabel mark="A" title={t("step.drink")} done={!!drink} />
          <Field
            label={t("field.whatMake")}
            value={drink}
            onChange={setDrink}
            placeholder={presetLabel("Iced Latte")}
            suggestions={drinkSuggestions}
          />
          <Divider />

  {/* 02 Method */}
          <StepLabel mark="B" title={t("step.method")} done={!!method} />
          <div className="flex flex-wrap gap-2">
            {METHODS.map((m) => (
              <Chip
                key={m}
                label={presetLabel(m)}
                active={methodChoice === m}
                onClick={() => setMethodChoice(m)}
              />
            ))}
            {/* Rendered separately, not part of METHODS — "Other" is an
                affordance, never a stored value. */}
            <Chip
              label={METHOD_OTHER}
              active={isOtherMethod}
              onClick={() => setMethodChoice(METHOD_OTHER)}
            />
          </div>

          {isOtherMethod && (
            <div className="mt-4">
              <Field
                label={t("field.whichMethod")}
                value={customMethod}
                onChange={setCustomMethod}
                placeholder={presetLabel("Siphon")}
                suggestions={customMethodSuggestions}
              />
            </div>
          )}
          </>
        )}

        {step === 1 && (
          <>
  {/* 04 Beans */}
          <StepLabel mark="C" title={t("step.beans")} done={isBlend ? blendNamed : !!beanName} />

          {/* The bag comes before the bean fields because picking it is what
              fills them in. Hidden for blends: a bag carries one set of
              origin/process fields, while a blend's components are per cup. */}
          {!isBlend && (
            <div className="mb-5">
              <span
                className="mb-2 block text-[10px] tracking-[0.1em] uppercase"
                style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
              >
                {t("bag.pick")}
              </span>
              {pickableBags.length === 0 ? (
                <p
                  className="text-[13px]"
                  style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
                >
                  {t("bag.pickNone")}
                </p>
              ) : (
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label={t("bag.pick")}
                >
                  {pickableBags.map((b) => (
                    <Chip
                      key={b.id}
                      label={bagName(b)}
                      active={bagId === b.id}
                      onClick={() => chooseBag(bagId === b.id ? null : b)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Single origin vs blend leads the section, since it decides which
              fields follow. Tapping the active chip clears it, so a bag you're
              unsure about stays unrecorded rather than being guessed. */}
          <div className="flex flex-wrap gap-2 mb-5">
            {BEAN_TYPES.map((bt) => (
              <Chip
                key={bt}
                label={presetLabel(bt)}
                active={beanType === bt}
                onClick={() => {
                  const next = beanType === bt ? "" : bt;
                  // A blend keeps its own bean components; a bag link would
                  // contradict them, so switching to Blend drops it.
                  if (next === "Blend") setBagId(null);
                  setBeanType(next);
                }}
              />
            ))}
          </div>

          {isBlend ? (
            <>
              {/* The roastery covers the whole bag — a blend is sold as one bag
                  by one roaster — so it sits above the per-bean rows. */}
              <div className="mb-5">
                <Field
                  label={t("field.roastery")}
                  value={beanName}
                  onChange={setBeanName}
                  placeholder="Elephant Grounds"
                  suggestions={suggestions.beanName}
                />
              </div>

              {components.map((c, i) => (
                <div
                  key={i}
                  className="mb-4 pb-4"
                  style={
                    i < components.length - 1 ? { borderBottom: `1px dashed ${TOKENS.rule}` } : undefined
                  }
                >
                  <div className="flex items-center justify-between mb-3">
                    <span
                      style={{
                        fontFamily: MONO,
                        fontSize: 10,
                        color: TOKENS.inkFaint,
                        letterSpacing: "0.1em",
                      }}
                    >
                      {t("form.beanN", { n: i + 1 })}
                    </span>
                    {components.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeComponent(i)}
                        aria-label={t("form.removeBean", { n: i + 1 })}
                        style={{ color: TOKENS.rule }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                    <Field
                      label={t("field.origin")}
                      value={c.origin}
                      onChange={(v) => updateComponent(i, "origin", v)}
                      placeholder={presetLabel("Brazil")}
                      suggestions={suggestions.origin}
                    />
                    <Field
                      label={t("field.proportion")}
                      value={c.percent}
                      onChange={(v) => updateComponent(i, "percent", v)}
                      placeholder="50"
                      mono
                      inputMode="decimal"
                      suffix="%"
                    />
                    {/* A specific lot or varietal, if the bag names one. Shown on
                        the share card only when this component has no origin. */}
                    <Field
                      label={t("field.lotBean")}
                      value={c.name}
                      onChange={(v) => updateComponent(i, "name", v)}
                      placeholder={t("field.optional")}
                    />
                    {/* A datalist rather than chips: process repeats per bean, and
                        four chip rows per component would swamp the form. */}
                    <Field
                      label={t("field.process")}
                      value={c.process}
                      onChange={(v) => updateComponent(i, "process", v)}
                      placeholder={presetLabel("Natural")}
                      suggestions={PROCESSES}
                    />
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between mb-5">
                {components.length < MAX_BLEND_COMPONENTS ? (
                  <button
                    type="button"
                    onClick={addComponent}
                    className="bl-press bl-quiet text-[10px] uppercase tracking-[0.08em]"
                    style={{ fontFamily: MONO, color: TOKENS.espresso, textDecoration: "underline" }}
                  >
                    {t("form.addBean")}
                  </button>
                ) : (
                  <span />
                )}
                {/* Advisory only — 50/50 approximations are normal and shouldn't
                    block a save. */}
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: 10,
                    letterSpacing: "0.08em",
                    color: blendTotal === 100 ? TOKENS.caramel : TOKENS.inkFaint,
                  }}
                >
                  TOTAL {blendTotal}%
                  {blendTotal !== 100 && blendTotal > 0 ? " ✳" : ""}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-4 mb-4">
                <Field
                  label={t("field.nameRoaster")}
                  value={beanName}
                  onChange={setBeanName}
                  placeholder="Tim Wendelboe"
                  suggestions={suggestions.beanName}
                />
                <Field
                  label={t("field.origin")}
                  value={origin}
                  onChange={setOrigin}
                  placeholder={presetLabel("Ethiopia")}
                  suggestions={suggestions.origin}
                />
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                {PROCESSES.map((pr) => (
                  <Chip key={pr} label={presetLabel(pr)} active={process === pr} onClick={() => setProcess(pr)} />
                ))}
              </div>
            </>
          )}

          {/* Roast level and date apply to the bag either way — a blend is
              roasted as one. */}
          <div className="grid grid-cols-2 gap-x-4 mb-4">
            <Field label={t("field.roastDate")} type="date" value={roastDate} onChange={setRoastDate} />
          </div>
          <div className="flex flex-wrap gap-2">
            {ROASTS.map((r) => (
              <Chip key={r} label={presetLabel(r)} active={roast === r} onClick={() => setRoast(r)} />
            ))}
          </div>
          <Divider />

  {/* 05 Milk — optional; a long black just leaves this blank */}
          <StepLabel mark="D" title={t("step.milk")} done={!!milkBrand || !!milkType} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Field
              label={t("field.brand")}
              value={milkBrand}
              onChange={setMilkBrand}
              placeholder="Greenfields"
              suggestions={suggestions.milkBrand}
            />
            <Field
              label={t("field.kind")}
              value={milkType}
              onChange={setMilkType}
              placeholder={presetLabel("Fresh Milk")}
              suggestions={milkTypeSuggestions}
            />
          </div>
          </>
        )}

        {step === 2 && (
          <>
  {/* 03 Equipment */}
          <StepLabel mark="E" title={t("step.equipment")} done={!!machineBrand || !!grinder} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Field
              label={t("field.brewerBrand")}
              value={machineBrand}
              onChange={setMachineBrand}
              placeholder="Hario"
              suggestions={suggestions.machineBrand}
            />
            <Field
              label={t("field.brewerModel")}
              value={machineModel}
              onChange={setMachineModel}
              placeholder="V60-02"
              suggestions={suggestions.machineModel}
            />
            <Field
              label={t("field.grinder")}
              value={grinder}
              onChange={setGrinder}
              placeholder="Comandante C40"
              suggestions={suggestions.grinder}
            />
          </div>
          </>
        )}

        {step === 3 && (
          <>
  {/* 06 Parameters */}
          <StepLabel mark="F" title={t("step.parameters")} done={!!dose && !!water} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Field
              label={t("field.dose")}
              value={dose}
              onChange={setDose}
              mono
              suffix="g"
              inputMode="decimal"
            />
            <Field
              label={t(outputFieldKey(method))}
              value={water}
              onChange={setWater}
              mono
              suffix="g"
              inputMode="decimal"
            />
            <Field
              label={t("field.temp")}
              value={temp}
              onChange={setTemp}
              mono
              suffix="°C"
              inputMode="decimal"
            />
            {/* Two integer boxes instead of one "m:ss" field — no colon to reach
                for, and seconds over 59 roll up on save. Cold brews steep for
                hours, so they get a single hours box instead; 12:00:00 is not
                something anyone can type. */}
            {isHourTime ? (
              <Field
                label={t("field.time")}
                value={timeHours}
                onChange={setTimeHours}
                mono
                suffix={t("unit.hours")}
                inputMode="decimal"
                placeholder="12"
              />
            ) : (
              <div className="grid grid-cols-2 gap-x-3">
                <Field
                  label={t("field.time")}
                  value={timeMin}
                  onChange={setTimeMin}
                  mono
                  suffix={t("unit.min")}
                  inputMode="numeric"
                  placeholder="2"
                />
                <Field
                  // Shares the "Time" label with the box beside it.
                  label=""
                  ariaLabel={t("field.aria.brewTimeSeconds")}
                  value={timeSec}
                  onChange={setTimeSec}
                  mono
                  suffix={t("unit.sec")}
                  inputMode="numeric"
                  placeholder="45"
                />
              </div>
            )}

            {/* Grind size and its unit stay side by side: the number is
                meaningless without knowing whether it counts clicks, dial
                numbers or microns. */}
            <Field
              label={t("field.grindSize")}
              value={grindSize}
              onChange={setGrindSize}
              placeholder="18"
              mono
              inputMode="decimal"
            />
            <Field
              label={t("field.unit")}
              value={grindUnit}
              onChange={setGrindUnit}
              placeholder={presetLabel("clicks")}
              suggestions={grindUnitSuggestions}
            />
            {/* The fine-tune dial on the side of the grinder. Optional, and on
                its own scale — the base setting and the micro-adjustment can
                count in different units on the same grinder. Lives next to
                the grind size it offsets, not next to the grinder itself. */}
            <Field
              label={t("field.microAdjust")}
              value={microAdjustment}
              onChange={setMicroAdjustment}
              placeholder="+3"
              mono
              inputMode="decimal"
            />
            <Field
              label={t("field.microUnit")}
              value={microAdjustmentUnit}
              onChange={setMicroAdjustmentUnit}
              placeholder={presetLabel("clicks")}
              suggestions={microAdjustmentUnitSuggestions}
            />
          </div>

          {/* Pour schedule — pourover only. A pourover is several pours, and the
              single Water/Time pair above describes the brew as a whole. */}
          {isPourover && (
            <div className="mt-6">
              <div className="flex items-center justify-between mb-1">
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: 10,
                    color: TOKENS.inkFaint,
                    letterSpacing: "0.1em",
                  }}
                >
                  {t("form.pours")}
                </span>
                {poursWater > 0 && (
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: 10,
                      letterSpacing: "0.08em",
                      // Advisory only: the pours should add up to the water above,
                      // but a rough log is better than a blocked save.
                      color: num(water) === poursWater ? TOKENS.caramel : TOKENS.inkFaint,
                    }}
                  >
                    {poursWater}g {t("form.total")}
                    {num(water) != null && num(water) !== poursWater ? " \u2733" : ""}
                  </span>
                )}
              </div>

              {/* Pour 1 is expected but not enforced — the save goes through
                  either way, since a partial log beats an abandoned one. */}
              {num(pours[0]?.water) == null && (
                <p className="text-[12px] mt-1" style={{ fontFamily: SERIF, color: TOKENS.caramel }}>
                  {t("form.pourNoWater")}
                </p>
              )}

              {pours.map((p, i) => (
                <div
                  key={i}
                  className="pt-3 mt-3"
                  style={{ borderTop: `1px dashed ${TOKENS.rule}` }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
                    >
                      {t("form.pourN", { n: i + 1 })}
                    </span>
                    <span className="flex items-center gap-3">
                      <span
                        style={{ fontFamily: MONO, fontSize: 12, color: TOKENS.ink }}
                      >
                        {pourRunningTotals[i] > 0 ? `${pourRunningTotals[i]}g` : ""}
                      </span>
                      {/* Pour 1 has no remove button: a pourover has at least one. */}
                      {i > 0 && (
                        <button
                          type="button"
                          onClick={() => removePour(i)}
                          aria-label={t("form.removePour", { n: i + 1 })}
                          style={{ color: TOKENS.rule }}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4">
                    <div className="grid grid-cols-2 gap-x-2">
                      <Field
                        label={t("field.at")}
                        ariaLabel={t("field.aria.pourMinutes", { n: i + 1 })}
                        value={p.timeMin}
                        onChange={(v) => updatePour(i, "timeMin", v)}
                        mono
                        suffix={t("unit.min")}
                        inputMode="numeric"
                        placeholder="0"
                      />
                      <Field
                        // Shares the "At" label with the box beside it.
                        label=""
                        ariaLabel={t("field.aria.pourSeconds", { n: i + 1 })}
                        value={p.timeSec}
                        onChange={(v) => updatePour(i, "timeSec", v)}
                        mono
                        suffix={t("unit.sec")}
                        inputMode="numeric"
                        placeholder="00"
                      />
                    </div>
                    <Field
                      label={t("field.water")}
                      value={p.water}
                      onChange={(v) => updatePour(i, "water", v)}
                      mono
                      suffix="g"
                      inputMode="decimal"
                      placeholder="50"
                    />
                  </div>
                </div>
              ))}

              {pours.length < MAX_POURS && (
                <button
                  type="button"
                  onClick={addPour}
                  className="bl-press bl-quiet mt-4 text-[10px] uppercase tracking-[0.08em]"
                  style={{ fontFamily: MONO, color: TOKENS.espresso, textDecoration: "underline" }}
                >
                  {t("form.addPour")}
                </button>
              )}
            </div>
          )}
          </>
        )}

        {step === 4 && (
          <>
  {/* 07 Tasting */}
          <StepLabel mark="G" title={t("step.tasting")} done={flavors.length > 0} />
          <div className="flex flex-wrap gap-2 mb-3">
            {FLAVORS.map((f) => (
              <Chip key={f} label={presetLabel(f)} active={flavors.includes(f)} onClick={() => toggleFlavor(f)} />
            ))}
            {customFlavors.map((f) => (
              <CustomChip
                key={f}
                label={f}
                active={flavors.includes(f)}
                onClick={() => toggleFlavor(f)}
                onRemove={() => deleteCustomFlavor(f)}
              />
            ))}
            {/* Inline input — Enter or the + button commits. Sits at the end of
                the chip row so it reads as "and here you can add more". */}
            <div
              className="flex items-center gap-1 rounded-full px-2 py-1"
              style={{ border: `1px dashed ${TOKENS.rule}` }}
            >
              <input
                type="text"
                value={newFlavor}
                onChange={(e) => {
                  setNewFlavor(e.target.value);
                  if (flavorError) setFlavorError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitCustomFlavor();
                  }
                }}
                placeholder={t("form.addTagPlaceholder")}
                maxLength={30}
                aria-label={t("form.newFlavorTag")}
                className="bg-transparent outline-none text-[13px] w-24"
                style={{ fontFamily: SERIF, color: TOKENS.ink }}
              />
              <button
                type="button"
                onClick={submitCustomFlavor}
                disabled={!newFlavor.trim()}
                aria-label={t("form.addTag")}
                className="bl-press rounded-full p-0.5 disabled:opacity-30"
                style={{ color: TOKENS.espresso }}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
          {flavorError && (
            <p
              role="status"
              className="text-[12px] mb-3"
              style={{ fontFamily: SERIF, color: TOKENS.caramel }}
            >
              {flavorError}
            </p>
          )}
          {!flavorError && customFlavors.length >= MAX_CUSTOM_FLAVORS && (
            <p
              className="text-[11px] mb-3"
              style={{ fontFamily: MONO, color: TOKENS.inkFaint, letterSpacing: "0.06em" }}
            >
              {t("form.customTagsCap", { n: MAX_CUSTOM_FLAVORS })}
            </p>
          )}

          <div className="flex items-center justify-between mb-5">
            <span
              style={{
                fontFamily: MONO,
                fontSize: 10,
                color: TOKENS.inkFaint,
                letterSpacing: "0.1em",
              }}
            >
              {t("form.rating")}
            </span>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setRating(i)}
                  aria-label={t("form.aria.rating", { n: i })}
                  className="bl-press p-0.5"
                  style={{ color: i <= rating ? TOKENS.caramel : TOKENS.rule }}
                >
                  <Coffee size={18} strokeWidth={i <= rating ? 2.4 : 1.8} />
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("form.notesPlaceholder")}
            rows={2}
            className="bl-input w-full bg-transparent outline-none resize-none text-[14px] pb-1.5"
            style={{
              fontFamily: SERIF,
              fontStyle: "italic",
              color: TOKENS.ink,
              borderBottom: `1px solid ${TOKENS.rule}`,
            }}
          />
          <Divider />

  {/* Photo + actions */}
          <div className="flex items-center gap-3">
            <label
              className="flex items-center justify-center rounded-sm cursor-pointer overflow-hidden shrink-0"
              style={{
                width: 64,
                height: 64,
                border: `1px dashed ${TOKENS.rule}`,
                background: photo ? "transparent" : TOKENS.paper,
              }}
            >
              {photo ? (
                <img src={photo} alt={t("form.photoAlt")} className="w-full h-full object-cover" />
              ) : (
                <Camera size={18} style={{ color: TOKENS.inkFaint }} />
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhoto}
                className="hidden"
              />
            </label>

            <div className="flex-1 flex gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="bl-press bl-solid flex-1 py-2.5 rounded-sm text-[12px] tracking-[0.08em] uppercase flex items-center justify-center gap-2"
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
                {saving
                  ? t("form.saving")
                  : saved
                    ? t("form.saved")
                    : isEditing
                      ? t("form.saveChanges")
                      : t("form.saveBrew")}
              </button>

              {isEditing ? (
                <button
                  type="button"
                  onClick={onExitEdit}
                  disabled={saving}
                  className="bl-press bl-quiet flex items-center justify-center w-11 rounded-sm shrink-0"
                  style={{ border: `1px solid ${TOKENS.rule}`, color: TOKENS.inkFaint }}
                  aria-label={t("form.cancelEditing")}
                  title={t("form.cancel")}
                >
                  <X size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSharing(true)}
                  disabled={!lastSaved}
                  className="bl-press bl-quiet flex items-center justify-center w-11 rounded-sm shrink-0"
                  style={{
                    border: `1px solid ${TOKENS.rule}`,
                    color: lastSaved ? TOKENS.ink : TOKENS.rule,
                    cursor: lastSaved ? "pointer" : "default",
                  }}
                  aria-label={t("form.shareSaved")}
                  title={
                    lastSaved ? t("form.shareSaved") : t("form.shareFirst")
                  }
                >
                  <Share2 size={15} />
                </button>
              )}
            </div>
          </div>
          </>
        )}
        </div>
      </div>

          {/* Why the picked photo will not be stored. Deliberately outside the
              `error` slot: saving clears that, and this must survive the save
              so the result screen explains why the brew has no photo. */}
          {photoIssue && (
            <p
              className="mt-2 text-[12px] leading-snug"
              style={{ fontFamily: SANS, color: TOKENS.red }}
              role="alert"
            >
              {t("form.photoIssue", { reason: t(`form.photoReason.${photoIssue}`) })}
            </p>
          )}

      <div
        className="px-6 py-4 flex items-center justify-between gap-3"
        style={{ borderTop: `1px dashed ${TOKENS.rule}` }}
      >
        {step > 0 ? (
          <button
            type="button"
            onClick={() => goToStep(step - 1)}
            className="bl-press bl-quiet flex items-center gap-1.5 text-[12px] uppercase tracking-[0.08em]"
            style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.inkFaint }}
          >
            <ChevronLeft size={14} />
            {t("form.back")}
          </button>
        ) : (
          <span />
        )}

        {/* No Next on the last page — Save lives there instead. */}
        {step < STEPS.length - 1 && (
          <button
            type="button"
            onClick={() => goToStep(step + 1)}
            className="bl-press bl-solid flex items-center gap-1.5 px-4 py-2 rounded-sm text-[12px] uppercase tracking-[0.08em]"
            style={{
              fontFamily: SANS,
              fontWeight: 700,
              background: TOKENS.espresso,
              color: TOKENS.card,
            }}
          >
            {t("form.next")}
            <ChevronRight size={14} />
          </button>
        )}
      </div>

      <div className="px-6 pb-6">
        {error && (
          <p
            className="mt-4 text-[14px]"
            style={{ fontFamily: SERIF, color: TOKENS.red }}
            role="alert"
          >
            {error}
          </p>
        )}

        {sharing && lastSaved && (
          <ShareSheet
            brew={lastSaved.row}
            photoBlob={lastSaved.photoBlob}
            onClose={() => setSharing(false)}
          />
        )}
      </div>
    </div>
  );
}
