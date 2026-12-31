import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import Login from "./Login";
import BrewForm from "./BrewForm";
import BrewHistory from "./BrewHistory";
import BrewTimer from "./BrewTimer";
import Insights from "./Insights";
import Bags from "./Bags";
import { TOKENS, SANS, MONO } from "./tokens";
import { suggestionsFrom } from "./brew";
import { IS_PRODUCTION } from "./env";
import { downloadExport } from "./exportData";
import LanguageToggle from "./LanguageToggle";
import { t, useLang } from "./i18n";
import { track } from "./analytics";
import GuestBanner, { GUEST_PENDING_KEY } from "./GuestBanner";

// Columns the form needs for carry-forward and autocomplete, plus the two
// Insights reads, plus History (notes, photo_path, thumb_path). Deliberately
// not `*` — anything not on this list is dropped. The set is the union of
// every view's needs so App fetches once and all three views read from the
// same list.
const SETUP_COLUMNS =
  "id,created_at,drink,method,machine_brand,machine_model,grinder,bean_name,bean_type,blend_components,origin,process,roast_level,roast_date,milk_brand,milk_type,grind_size,grind_unit,micro_adjustment,micro_adjustment_unit,dose_g,water_g,water_temp_c,brew_time_s,pours,rating,flavor_tags,notes,photo_path,thumb_path,bag_id";

// The bags table, whole — every field is shown or derived somewhere (summary
// remaining grams, freshness from roast_date, the picker's label).
const BAG_COLUMNS = "id,created_at,bean_name,origin,process,roast_level,roast_date,size_g";

// Suggestions only need a handful of text fields. Keeping this projection
// separate from SETUP_COLUMNS means we don't fetch notes, photos, dosing
// numbers, etc. for every brew every time we open the form — the autocomplete
// list runs on the small set, the form's initial values and History's data
// run on the full one.
const SUGGESTIONS_COLUMNS =
  "drink,method,machine_brand,machine_model,grinder,grind_unit,micro_adjustment_unit,bean_name,blend_components,origin,milk_brand,milk_type";

function Tab({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bl-press bl-quiet px-4 py-2 text-[12px] uppercase tracking-[0.1em]"
      style={{
        fontFamily: SANS,
        fontWeight: 700,
        color: active ? TOKENS.espresso : TOKENS.inkFaint,
        borderBottom: `2px solid ${active ? TOKENS.espresso : "transparent"}`,
      }}
    >
      {label}
    </button>
  );
}

export default function App() {
  // Subscribing here re-renders the whole tree on a language change; every
  // string below is resolved through t() during render.
  useLang();
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [tab, setTab] = useState("log");
  // Bumped on every successful save so the history list refetches when opened.
  const [refreshKey, setRefreshKey] = useState(0);
  // What the Log tab is showing:
  //   null                          a new brew, carried forward from the latest
  //   { mode: "edit",   brew, … }   changing a saved brew in place
  //   { mode: "repeat", brew }      a new brew, carried forward from THAT one
  // One field rather than two flags, so "editing" and "repeating" can't both
  // be true. photoUrl is the signed URL the history card already fetched,
  // reused as the edit preview so the form needn't sign it again.
  const [source, setSource] = useState(null);
  const editing = source?.mode === "edit" ? source : null;
  // The brew currently being brewed against the guided timer, or null. A
  // separate view rather than a `source` mode: while the timer is up the form
  // doesn't exist yet, and only a finished timer hands over to it.
  const [timing, setTiming] = useState(null);
  // undefined = still loading, null = no brews yet. The form waits for this so
  // its initial field values are right on first render rather than flashing
  // blank and then filling in.
  const [pastBrews, setPastBrews] = useState(undefined);
  // Same idea, smaller projection — only the columns the form's autocomplete
  // reads. Falls back to pastBrews when the small fetch fails so the user
  // never loses their suggestions because of a transient error.
  const [suggestionsBrews, setSuggestionsBrews] = useState(undefined);
  // Bags: undefined = loading, [] = none. A missing bags table (the 013
  // migration hasn't been run) comes back as a failed query — degrade to no
  // bags rather than blocking the app, same as the analytics table does.
  const [bags, setBags] = useState(undefined);
  // Set by "Brew" on a bag row: the bag a brand-new brew should start from,
  // with a nonce so tapping Brew again remounts the form even for the same bag.
  const [presetBag, setPresetBag] = useState(null);

  // Which format the Export button next to Sign out produces. JSON is the
  // safer default — round-trippable and the user can convert to CSV in a
  // spreadsheet if they want. Resets on reload (no localStorage).
  const [exportFormat, setExportFormat] = useState("json");

  const startEdit = (brew, photoUrl) => {
    setPresetBag(null);
    setSource({ mode: "edit", brew, photoUrl: photoUrl ?? null });
    setTab("log");
  };

  // Same setup, fresh cup: the brew is handed over as the carry-forward source
  // rather than as the row being edited, so saving writes a new row and the
  // tasting notes and photo start empty.
  const startRepeat = (brew) => {
    setPresetBag(null);
    setSource({ mode: "repeat", brew });
    setTab("log");
  };

  // "Brew" on a bag: a brand-new brew whose bean fields and bag link come from
  // that bag, while the rest of the setup still carries forward from history.
  const startBrewFromBag = (bag) => {
    setSource(null);
    setPresetBag({ bag, n: Date.now() });
    setTab("log");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };

  // Open the guided timer for a past brew. Closing it returns to History; a
  // finished timer hands over to the repeat form (pre-filled from the same
  // brew) with the measured time in place of the logged target.
  const startTimer = (brew) => {
    setTiming(brew);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };
  const finishTimer = (elapsedSec) => {
    const brewed = elapsedSec > 0 ? { ...timing, brew_time_s: elapsedSec } : timing;
    setTiming(null);
    startRepeat(brewed);
  };

  const finishEdit = () => {
    setSource(null);
    setPresetBag(null);
    setTab("history");
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setCheckingSession(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setCheckingSession(false);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // Funnel entry point: one `app_opened` per page load, carrying whether the
  // visitor arrived signed in. `once` is what keeps StrictMode's double-run of
  // effects (dev only) from counting two visits.
  useEffect(() => {
    if (checkingSession) return;
    track("app_opened", { signedIn: Boolean(session) }, { once: true });
  }, [checkingSession, session]);

  // The other end of the guest funnel: someone who tapped "Save my log" comes
  // back from Google as a permanent user on the same account, so their brews
  // are already theirs. Cleared on read so a reload doesn't count twice.
  useEffect(() => {
    if (!session || session.user?.is_anonymous) return;
    try {
      if (localStorage.getItem(GUEST_PENDING_KEY) === "1") {
        localStorage.removeItem(GUEST_PENDING_KEY);
        track("guest_linked", { provider: "google" });
      }
    } catch {
      // Blocked storage: the event is a nice-to-have, never worth an error.
    }
  }, [session]);

  useEffect(() => {
    if (!session) {
      setPastBrews(undefined);
      setSuggestionsBrews(undefined);
      setBags(undefined);
      setPresetBag(null);
      return;
    }
    let cancelled = false;

    // All three fetches run in parallel. pastBrews carries every view's data;
    // suggestionsBrews carries just the autocomplete projection; bags feeds the
    // Bags tab, the bean picker and remaining-weight maths. A failure on any of
    // them only costs the affected feature — suggestions fall back to the full
    // set, bags to an empty list, and the form/Insights wait on pastBrews.
    Promise.all([
      supabase
        .from("brews")
        .select(SETUP_COLUMNS)
        .order("created_at", { ascending: false })
        .then(({ data }) => data ?? null),
      supabase
        .from("brews")
        .select(SUGGESTIONS_COLUMNS)
        .order("created_at", { ascending: false })
        .then(({ data }) => data ?? null),
      supabase
        .from("bags")
        .select(BAG_COLUMNS)
        .order("created_at", { ascending: false })
        .then(({ data }) => data ?? null),
    ]).then(([full, small, bagRows]) => {
      if (cancelled) return;
      setPastBrews(full);
      // null from the small fetch is treated as "use the big set as a
      // fallback" by leaving suggestionsBrews undefined; suggestionsFrom
      // accepts any array.
      setSuggestionsBrews(small ?? full);
      setBags(bagRows ?? []);
    });

    return () => {
      cancelled = true;
    };
  }, [session, refreshKey]);

  // Switching tabs (or starting an edit / repeat, which also flips the tab)
  // takes you to a fresh view — start it at the top. Instant rather than
  // smooth so it doesn't race the form's slide animation between steps.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [tab]);

  const shell = (children) => (
    <div
      style={{ background: TOKENS.paper, minHeight: "100vh" }}
      className="bl-paper w-full flex flex-col items-center py-10 px-4"
    >
      {children}
    </div>
  );

  if (checkingSession) return shell(null);
  if (!session) return shell(<Login />);

  // A guest is a real Supabase user with no identity attached — same RLS, same
  // queries — but the log is reachable only from this browser, which is why
  // the banner exists and why signing out is phrased as discarding.
  const isGuest = Boolean(session.user?.is_anonymous);

  const signOut = () => {
    if (isGuest && !window.confirm(t("app.guestSignOutConfirm"))) return;
    supabase.auth.signOut();
  };

  // The timer takes over the whole page rather than living in the Log tab:
  // during a brew there is one thing to look at, and the header's tabs would
  // be an easy way to lose the clock by accident.
  if (timing) {
    return shell(
      <BrewTimer
        key={timing.id}
        brew={timing}
        onSave={finishTimer}
        onClose={() => setTiming(null)}
      />,
    );
  }

  return shell(
    <>
      <div
        className="w-full max-w-[480px] mb-6"
        style={{
          // Sticky so the tabs stay reachable when the History list is long —
          // otherwise switching tabs requires scrolling all the way back up.
          // Safe-area aware so the row sits below the notch on installed PWAs
          // and at the very top in a browser tab.
          position: "sticky",
          top: "env(safe-area-inset-top, 0px)",
          zIndex: 10,
          background: TOKENS.paper,
        }}
      >
        {/* Row 1: tabs. */}
        <div className="flex items-center" style={{ borderBottom: `1px solid ${TOKENS.rule}` }}>
          <Tab
            label={editing ? t("app.tab.editing") : t("app.tab.log")}
            active={tab === "log"}
            // Leaving the tab mid-edit would silently discard changes, so this
            // exits edit mode explicitly rather than stranding the form.
            onClick={() => (editing ? finishEdit() : setTab("log"))}
          />
          <Tab
            label={t("app.tab.history")}
            active={tab === "history"}
            onClick={() => {
              if (editing) finishEdit();
              else {
                setPresetBag(null);
                setTab("history");
              }
            }}
          />
          <Tab
            label={t("app.tab.insights")}
            active={tab === "insights"}
            onClick={() => {
              if (editing) finishEdit();
              else {
                setPresetBag(null);
                setTab("insights");
              }
            }}
          />
          <Tab
            label={t("app.tab.bags")}
            active={tab === "bags"}
            onClick={() => {
              if (editing) finishEdit();
              else {
                setPresetBag(null);
                setTab("bags");
              }
            }}
          />
        </div>
        {/* Row 2: right-side controls. Split onto its own row so the format
            toggle, Export, Dev badge and Sign out don't crowd the tabs. */}
        <div className="flex items-center justify-between gap-3 py-2">
          <LanguageToggle />
          {/* Kept as one cluster so adding the switch above doesn't spread the
              controls across the row. */}
          <div className="flex items-center gap-3">
          {/* Export. The toggle stays put across clicks so the choice is
              persistent; only the Export button itself disables when there's
              nothing to dump (still loading, or zero brews). */}
          <div
            className="bl-press rounded-full overflow-hidden flex"
            style={{ border: `1px solid ${TOKENS.rule}` }}
          >
            {["json", "csv"].map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setExportFormat(fmt)}
                aria-pressed={exportFormat === fmt}
                className="px-2.5 py-1 text-[10px] uppercase tracking-[0.08em]"
                style={{
                  fontFamily: MONO,
                  fontWeight: exportFormat === fmt ? 600 : 400,
                  background: exportFormat === fmt ? TOKENS.espressoSoft : "transparent",
                  color: exportFormat === fmt ? TOKENS.espresso : TOKENS.inkFaint,
                }}
              >
                {fmt}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => downloadExport(pastBrews ?? [], exportFormat)}
            disabled={!pastBrews || pastBrews.length === 0}
            className="bl-press bl-quiet text-[10px] uppercase tracking-[0.1em]"
            style={{
              fontFamily: MONO,
              color: !pastBrews || pastBrews.length === 0 ? TOKENS.rule : TOKENS.inkFaint,
              cursor: !pastBrews || pastBrews.length === 0 ? "default" : "pointer",
            }}
            title={
              !pastBrews
                ? t("app.exportTitle.loading")
                : pastBrews.length === 0
                  ? t("app.exportTitle.empty")
                  : t("app.exportTitle.download", {
                      n: pastBrews.length,
                      fmt: exportFormat.toUpperCase(),
                    })
            }
          >
            {t("app.export")}
          </button>
          {/* Both environments point at the same database and look identical,
              so the only way to tell them apart is to say so. */}
          {!IS_PRODUCTION && (
            <span
              className="px-1.5 py-0.5 rounded-sm text-[10px] uppercase tracking-[0.1em]"
              style={{
                fontFamily: MONO,
                fontWeight: 600,
                color: TOKENS.card,
                background: TOKENS.caramel,
              }}
              title={t("app.devTitle")}
            >
              {t("app.dev")}
            </span>
          )}
          <button
            type="button"
            onClick={signOut}
            className="bl-press bl-quiet text-[10px] uppercase tracking-[0.1em]"
            style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
          >
            {isGuest ? t("app.signOutGuest") : t("app.signOut")}
          </button>
          </div>
        </div>
      </div>

      {isGuest && <GuestBanner />}

      {tab === "log" ? (
        // Wait for the history and bag fetches so the form's initial values are
        // correct on first render; they run in one parallel batch on sign-in.
        pastBrews === undefined || bags === undefined ? null : (
          <BrewForm
            // Remounting on mode change is what re-reads the initial field
            // values, so editing a brew loads its data instead of keeping
            // whatever was on screen.
            // Remounting is what re-reads the initial field values, so the key
            // has to change for every distinct thing the form can be showing.
            key={
              source
                ? `${source.mode}-${source.brew.id}`
                : presetBag
                  ? `new-bag-${presetBag.n}`
                  : "new"
            }
            brew={editing?.brew ?? null}
            initialPhotoUrl={editing?.photoUrl ?? null}
            pastBrews={pastBrews ?? []}
            bags={bags ?? []}
            presetBag={source ? null : presetBag?.bag ?? null}
            repeatFrom={source?.mode === "repeat" ? source.brew : null}
            repeating={source?.mode === "repeat"}
            suggestions={suggestionsFrom(suggestionsBrews ?? pastBrews ?? [])}
            onSaved={() => setRefreshKey((k) => k + 1)}
            onExitEdit={finishEdit}
          />
        )
      ) : tab === "history" ? (
        <BrewHistory
          brews={pastBrews ?? []}
          isLoading={pastBrews === undefined}
          setBrews={setPastBrews}
          refreshKey={refreshKey}
          onEdit={startEdit}
          onRepeat={startRepeat}
          onTimer={startTimer}
        />
      ) : tab === "insights" ? (
        // Reuses the fetch above rather than querying again.
        <Insights brews={pastBrews ?? []} />
      ) : (
        <Bags
          bags={bags ?? []}
          brews={pastBrews ?? []}
          isLoading={bags === undefined}
          onBrew={startBrewFromBag}
          onRefresh={() => setRefreshKey((k) => k + 1)}
        />
      )}

      <div
        className="mt-10 flex items-center justify-center gap-4 text-[11px]"
        style={{ fontFamily: SANS, color: TOKENS.inkFaint }}
      >
        <a href="/privacy" className="underline underline-offset-2">
          {t("app.privacy")}
        </a>
        <a href="/terms" className="underline underline-offset-2">
          {t("app.terms")}
        </a>
      </div>
    </>,
  );
}
