import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Coffee, Loader2, Pencil, RefreshCw, Repeat, Share2, Timer, Trash2 } from "lucide-react";
import { supabase } from "./supabaseClient";
import { TOKENS, SANS, MONO, SERIF, PHOTO_BUCKET, THUMB_BUCKET } from "./tokens";
import {
  formatBrewTime,
  ratioOf,
  daysOffRoast,
  milkLabel,
  grindLabel,
  microAdjustLabel,
  beansLabel,
  poursLabel,
  originLabel,
} from "./brew";
import { t, useLang, presetLabel, localeTag, brewName } from "./i18n";
import { timerPlan } from "./timerPlan";
import { errorMessageKey, logError } from "./errors";
import ShareSheet from "./ShareSheet";
import { shouldExpand, tapCard, toggleExpandAll } from "./brewHistoryExpand";
import {
  thumbLookupPath,
  lookupThumbUrl,
  shouldSignOnLazy,
  pathsNeedingRefresh,
} from "./brewPhoto";

// Signed URLs are bearer tokens: anyone holding one can fetch the photo until
// it expires, with no further auth. History only ever renders thumbnails at
// 56-72px, so they need a much shorter life than the full-size photo, which is
// only signed long enough to open the share card. Short TTLs also shrink the
// window in which a URL copied out of devtools is still usable.
const THUMB_URL_TTL_SECONDS = 15 * 60; // 15 minutes
const PHOTO_URL_TTL_SECONDS = 60 * 60; // 1 hour, share/download only
// Re-sign this long before expiry, so a tab left open never shows a broken
// image. Comfortably longer than one lazy-signing pass.
const URL_REFRESH_SLACK_MS = 2 * 60 * 1000; // 2 minutes

function formatDate(iso) {
  if (!iso) return "";
  // Follows the app's language, not the machine's — passing `undefined` here
  // meant an English UI showed Indonesian month names on an id-ID phone.
  return new Date(iso).toLocaleString(localeTag(), {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function FilterBar({ brews, method, setMethod, query, setQuery, minRating, setMinRating, onClear, active }) {
  // Only offer methods that actually appear in your history — a filter that
  // can only ever return nothing isn't worth showing.
  const methods = useMemo(
    () => [...new Set(brews.map((b) => b.method).filter(Boolean))],
    [brews],
  );

  return (
    <div
      className="mb-4 pb-4"
      style={{ borderBottom: `1px dashed ${TOKENS.rule}` }}
    >
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("history.search")}
        className="bl-input w-full bg-transparent outline-none pb-1.5 text-[14px] mb-3"
        style={{
          fontFamily: SERIF,
          color: TOKENS.ink,
          borderBottom: `1px solid ${TOKENS.rule}`,
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        {methods.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMethod(method === m ? null : m)}
            className="bl-press bl-chip px-2.5 py-1 rounded-full text-[12px]"
            style={{
              fontFamily: SERIF,
              border: `1px solid ${method === m ? TOKENS.espresso : TOKENS.rule}`,
              background: method === m ? TOKENS.espressoSoft : "transparent",
              color: method === m ? TOKENS.espresso : TOKENS.inkFaint,
            }}
          >
            {presetLabel(m)}
          </button>
        ))}

        <span className="flex items-center gap-1 ml-auto">
          <span
            className="mr-1"
            style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
          >
            {t("history.min")}
          </span>
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              // Tapping the active threshold clears it, so there's always a way
              // back to "any rating" without hunting for the reset.
              onClick={() => setMinRating(minRating === i ? 0 : i)}
              aria-label={t("history.aria.minCups", { n: i })}
              className="bl-press p-0.5"
              style={{ color: i <= minRating ? TOKENS.caramel : TOKENS.rule }}
            >
              <Coffee size={14} strokeWidth={i <= minRating ? 2.4 : 1.8} />
            </button>
          ))}
        </span>
      </div>

      {active && (
        <button
          type="button"
          onClick={onClear}
          className="bl-press bl-quiet mt-3 text-[10px] uppercase tracking-[0.08em]"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint, textDecoration: "underline" }}
        >
          {t("history.clearFilters")}
        </button>
      )}
    </div>
  );
}

function Meta({ label, value }) {
  if (!value) return null;
  return (
    <div>
      <div
        style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
      >
        {label}
      </div>
      <div style={{ fontFamily: MONO, fontSize: 14, color: TOKENS.caramel }}>{value}</div>
    </div>
  );
}

function CollapsedBrew({ brew, photoUrl, onToggle, expanded }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={t("history.aria.toggle", {
        name: brewName(brew),
        action: t(expanded ? "history.action.collapse" : "history.action.expand"),
      })}
      className="w-full text-left flex gap-3 p-3 items-center bl-press"
    >
      <div
        className="shrink-0 rounded-sm overflow-hidden flex items-center justify-center"
        style={{
          width: 56,
          height: 56,
          background: TOKENS.paper,
          border: `1px solid ${TOKENS.rule}`,
        }}
      >
        {photoUrl ? (
          <img src={photoUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <Coffee size={16} style={{ color: TOKENS.rule }} />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3
            className="text-[14px] truncate"
            style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.ink }}
          >
            {brew.drink || brew.method || t("history.brewFallback")}
          </h3>
          <span
            className="shrink-0 flex items-center gap-0.5"
            aria-label={t("form.aria.rating", { n: brew.rating ?? 0 })}
          >
            {[1, 2, 3, 4, 5].map((i) => (
              <Coffee
                key={i}
                size={11}
                strokeWidth={i <= (brew.rating ?? 0) ? 2.4 : 1.8}
                style={{ color: i <= (brew.rating ?? 0) ? TOKENS.caramel : TOKENS.rule }}
              />
            ))}
          </span>
        </div>

        <p
          className="text-[12px] mt-0.5 truncate"
          style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
        >
          {/* method first, then roastery, then origin. Truncate falls back to
              t("history.noBean") so the line is never blank. */}
          {[brew.method, brew.bean_name, originLabel(brew)]
            .filter(Boolean)
            .join(" · ") || t("history.noBean")}
        </p>

        <div className="flex items-center justify-between gap-2 mt-1.5">
          <div className="flex flex-wrap gap-1 min-w-0">
            {brew.flavor_tags?.length > 0 ? (
              brew.flavor_tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 rounded-full text-[10px] truncate max-w-[100px]"
                  style={{
                    fontFamily: SERIF,
                    background: TOKENS.espressoSoft,
                    color: TOKENS.espresso,
                  }}
                >
                  {presetLabel(tag)}
                </span>
              ))
            ) : (
              <span
                className="text-[11px] italic"
                style={{ fontFamily: SERIF, color: TOKENS.rule }}
              >
                {t("history.noNotes")}
              </span>
            )}
            {brew.flavor_tags?.length > 3 && (
              <span
                className="text-[10px]"
                style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
              >
                +{brew.flavor_tags.length - 3}
              </span>
            )}
          </div>
          <span
            className="shrink-0 text-[10px]"
            style={{ fontFamily: MONO, color: TOKENS.inkFaint, letterSpacing: "0.08em" }}
          >
            {formatDate(brew.created_at)}
          </span>
        </div>
      </div>

      <ChevronDown
        size={14}
        className="shrink-0 transition-transform"
        style={{
          color: TOKENS.inkFaint,
          transform: expanded ? "rotate(180deg)" : "none",
        }}
      />
    </button>
  );
}

function ExpandedBrew({ brew, photoUrl, onEdit, onRepeat, onTimer, onDelete, onShare, onToggle, deleting, sharing }) {
  const ratio = ratioOf(brew);
  // Only brews with a pour schedule or a logged brew time have something to
  // time; the button hides rather than opening an empty timer.
  const canTime = timerPlan(brew).canRun;
  // Unit words in these labels are stored values, so they're translated at
  // display time via presetLabel; the numbers are not touched.
  const brewTime = formatBrewTime(brew.brew_time_s, {
    h: t("unit.hourShort"),
    m: t("unit.minShort"),
  });
  // Relative to when this brew was made, not today — see daysOffRoast.
  const rest = daysOffRoast(brew.roast_date, brew.created_at);
  const milk = milkLabel(brew, presetLabel);
  const grind = grindLabel(brew, presetLabel);
  const microAdjust = microAdjustLabel(brew, presetLabel);
  const pours = poursLabel(brew, { h: t("unit.hourShort"), m: t("unit.minShort") });
  // Deleting is irreversible, so the trash icon arms a confirm rather than
  // firing straight away.
  const [confirming, setConfirming] = useState(false);

  return (
    <div>
      <div className="flex gap-4 p-4">
        <div
          className="shrink-0 rounded-sm overflow-hidden flex items-center justify-center"
          style={{
            width: 72,
            height: 72,
            background: TOKENS.paper,
            border: `1px solid ${TOKENS.rule}`,
          }}
        >
          {photoUrl ? (
            <img src={photoUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <Coffee size={18} style={{ color: TOKENS.rule }} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3
              className="text-[14px] truncate"
              style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.ink }}
            >
              {brew.drink || brew.method || t("history.brewFallback")}
            </h3>
            <button
              type="button"
              onClick={onToggle}
              aria-label={t("history.collapse")}
              className="bl-press p-1"
              style={{ color: TOKENS.inkFaint }}
            >
              <ChevronUp size={14} />
            </button>
          </div>

          <p
            className="text-[14px] mt-0.5 truncate"
            style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
          >
            {/* Method moves here once a drink is named, so it isn't lost. */}
            {[brew.drink ? brew.method : null, beansLabel(brew)]
              .filter(Boolean)
              .join(" · ") || t("history.noBean")}
          </p>

          {/* Grouped with the beans line — both describe what went in the cup. */}
          {milk && (
            <p
              className="text-[12px] mt-1 truncate"
              style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
            >
              {milk}
            </p>
          )}

          <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3">
            <Meta label={t("history.meta.ratio")} value={ratio} />
            <Meta label={t("history.meta.dose")} value={brew.dose_g ? `${brew.dose_g}g` : null} />
            <Meta label={t("history.meta.temp")} value={brew.water_temp_c ? `${brew.water_temp_c}°C` : null} />
            <Meta label={t("history.meta.time")} value={brewTime} />
            <Meta label={t("history.meta.beans")} value={brew.bean_type} />
            <Meta label={t("history.meta.grind")} value={grind} />
            <Meta label={t("history.meta.micro")} value={microAdjust} />
            <Meta label={t("history.meta.offRoast")} value={rest == null ? null : `${rest}${t("history.unit.days")}`} />
          </div>

          {/* The pour schedule is the whole point of recording it — a pourover
              can't be reproduced from the totals alone. */}
          {pours && (
            <p className="text-[12px] mt-2" style={{ fontFamily: MONO, color: TOKENS.inkFaint }}>
              <span style={{ letterSpacing: "0.1em", fontSize: 10 }}>{t("history.pours")} </span>
              {pours}
            </p>
          )}

          {brew.flavor_tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {brew.flavor_tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded-full text-[12px]"
                  style={{
                    fontFamily: SERIF,
                    background: TOKENS.espressoSoft,
                    color: TOKENS.espresso,
                  }}
                >
                  {presetLabel(tag)}
                </span>
              ))}
            </div>
          )}

          {brew.notes && (
            <p
              className="text-[14px] mt-3"
              style={{ fontFamily: SERIF, fontStyle: "italic", color: TOKENS.ink }}
            >
              {brew.notes}
            </p>
          )}

          <div className="mt-3 flex items-center justify-between gap-3">
            <span
              style={{
                fontFamily: MONO,
                fontSize: 10,
                color: TOKENS.inkFaint,
                letterSpacing: "0.08em",
              }}
            >
              {formatDate(brew.created_at)}
            </span>

            {deleting ? (
              <span
                className="flex items-center gap-1.5"
                style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint }}
              >
                <Loader2 size={11} className="animate-spin" />
                {t("history.deleting")}
              </span>
            ) : confirming ? (
              <span className="flex items-center gap-3">
                <span style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint }}>
                  {t("history.deleteConfirm")}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="bl-press bl-quiet text-[10px] uppercase tracking-[0.08em]"
                  style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
                >
                  {t("form.cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(brew)}
                  className="bl-press bl-quiet text-[10px] uppercase tracking-[0.08em]"
                  style={{ fontFamily: MONO, fontWeight: 600, color: TOKENS.red }}
                >
                  {t("history.delete")}
                </button>
              </span>
            ) : (
              <span className="flex items-center gap-3">
                {canTime && (
                  <button
                    type="button"
                    onClick={() => onTimer(brew)}
                    aria-label={t("history.aria.timerBrew", { name: brewName(brew) })}
                    title={t("history.timerBrew")}
                    className="bl-press bl-quiet"
                    style={{ color: TOKENS.caramel }}
                  >
                    <Timer size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRepeat(brew)}
                  aria-label={t("history.aria.brewAgain", { name: brewName(brew) })}
                  title={t("history.brewAgain")}
                  className="bl-press bl-quiet"
                  style={{ color: TOKENS.inkFaint }}
                >
                  <Repeat size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => onShare(brew)}
                  disabled={sharing}
                  aria-label={t("history.aria.share", { name: brewName(brew) })}
                  className="bl-press bl-quiet"
                  title={t("history.shareBrew")}
                  style={{ color: TOKENS.inkFaint }}
                >
                  {sharing ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Share2 size={13} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onEdit(brew, photoUrl)}
                  aria-label={t("history.aria.edit", { name: brewName(brew) })}
                  className="bl-press bl-quiet"
                  title={t("history.editBrew")}
                  style={{ color: TOKENS.inkFaint }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  aria-label={t("history.aria.delete", { name: brewName(brew) })}
                  className="bl-press bl-danger"
                  title={t("history.deleteBrew")}
                  style={{ color: TOKENS.rule }}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function BrewCard({ brew, photoUrl, expanded, onToggle, onEdit, onRepeat, onTimer, onDelete, onShare, deleting, sharing }) {
  return (
    <li
      className="bl-paper rounded-sm overflow-hidden"
      style={{
        background: TOKENS.card,
        border: `1px solid ${TOKENS.rule}`,
        boxShadow: "0 1px 2px rgba(32,29,26,0.04)",
      }}
    >
      {expanded ? (
        <ExpandedBrew
          brew={brew}
          photoUrl={photoUrl}
          onEdit={onEdit}
          onRepeat={onRepeat}
          onTimer={onTimer}
          onDelete={onDelete}
          onShare={onShare}
          onToggle={onToggle}
          deleting={deleting}
          sharing={sharing}
        />
      ) : (
        <CollapsedBrew brew={brew} photoUrl={photoUrl} onToggle={onToggle} expanded={expanded} />
      )}
    </li>
  );
}

export default function BrewHistory({
  brews: brewsProp,
  isLoading,
  setBrews,
  refreshKey,
  onEdit,
  onRepeat,
  onTimer,
}) {
  // Subscribing here re-renders the list when the language changes; every
  // label below resolves through t() during render.
  useLang();
  // Brews come from App now — single fetch shared with the form and
  // Insights. App passes setBrews so this view can still reflect a delete
  // locally without a full refetch.
  const brews = brewsProp ?? [];
  const [photoUrls, setPhotoUrls] = useState({});
  const [deletingId, setDeletingId] = useState(null);
  const [sharingId, setSharingId] = useState(null);
  const [shareTarget, setShareTarget] = useState(null); // { brew, photoBlob }

  const [method, setMethod] = useState(null);
  const [query, setQuery] = useState("");
  const [minRating, setMinRating] = useState(0);
  // Accordion: which brew the user has explicitly opened. Null when nothing
  // is open. Reset on reload — there's no value in remembering it.
  const [expandedId, setExpandedId] = useState(null);
  // "Expand all" overrides the per-card expandedId: every card renders
  // expanded, with the chevron pointing up on each.
  const [expandAll, setExpandAll] = useState(false);

  const filtersActive = Boolean(method) || query.trim() !== "" || minRating > 0;

  const clearFilters = () => {
    setMethod(null);
    setQuery("");
    setMinRating(0);
  };

  // Filtering happens client-side over the rows already fetched. At this scale
  // that's instant and avoids a round trip per keystroke; if history ever grows
  // into the thousands this is the thing to move server-side.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return brews.filter((b) => {
      if (method && b.method !== method) return false;
      if (minRating > 0 && (b.rating ?? 0) < minRating) return false;
      if (q) {
        const haystack = [
          b.drink,
          // beansLabel covers names, origins and percentages for a blend as
          // well as a single origin; component processes need adding by hand.
          beansLabel(b),
          ...(Array.isArray(b.blend_components) ? b.blend_components : []).map((c) => c?.process),
          b.notes,
          b.process,
          b.roast_level,
          b.milk_brand,
          b.milk_type,
          b.bean_type,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [brews, method, query, minRating]);
  // Kept separate from `error`: a failed delete should appear beneath the list,
  // not replace it, since everything else on screen is still valid.
  const [deleteError, setDeleteError] = useState(null);

  // Sign thumbnail URLs for the rows currently passed in. The rows themselves
  // come from App — this effect only deals with the per-tab ephemeral state
  // of "which photos have a fresh signed URL today".
  //
  // Lazy strategy: sign the first batch eagerly so the viewport never shows
  // blank thumbnails, then IntersectionObserver signs more cards as they
  // scroll into view. The visible-window padding (see shouldSignOnLazy)
  // pre-signs a little ahead of the user so scrolling feels instant.
  const signPath = useCallback(
    async (path, bucket) => {
      // Thumbs are what History renders, so they get the short TTL; the full
      // bucket is only used if a brew has no thumb (a pre-thumbnail row).
      const ttl = bucket === THUMB_BUCKET ? THUMB_URL_TTL_SECONDS : PHOTO_URL_TTL_SECONDS;
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls([path], ttl);

      if (error || !data || !data[0]?.signedUrl || data[0]?.error) {
        if (error) logError("history.signUrl", error);
        return;
      }

      const url = data[0].signedUrl;
      // Track the deadline alongside the URL so the refresh effect below can
      // re-sign before the token dies rather than after the image breaks.
      const expiresAt = Date.now() + ttl * 1000;
      setPhotoUrls((prev) => {
        if (prev[path]?.url === url) return prev;
        return { ...prev, [path]: { url, expiresAt } };
      });
    },
    [],
  );

  // Visible-window tracking for the lazy signer. -1 means "no IO signal yet".
  const [visibleWindow, setVisibleWindow] = useState({ lowest: -1, highest: -1 });

  // Reset the URL cache when the row list shape changes (a save, a delete).
  // refreshKey covers both, and a deep-equality check on the row ids keeps
  // unrelated re-renders from blowing away a still-valid cache.
  const rowIds = brews.map((b) => b.id).join("|");
  useEffect(() => {
    setPhotoUrls({});
    setVisibleWindow({ lowest: -1, highest: -1 });
  }, [rowIds, refreshKey]);

  // Per-row ref collection. Keyed by index. The IO uses these to know which
  // <li> is which when it fires.
  const rowRefs = useRef(new Map());
  const setRowRef = useCallback((idx, el) => {
    if (el) rowRefs.current.set(idx, el);
    else rowRefs.current.delete(idx);
  }, []);

  // Single IntersectionObserver watching every <li>. Re-created whenever
  // the row list shape changes — when an <li> unmounts, the IO would still
  // hold a reference to it otherwise.
  useEffect(() => {
    if (brews.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        // Each entry carries a data-idx attribute we wrote on the <li>.
        // Track the min/max currently intersecting so the lazy rule has a
        // single window to reason about.
        const intersecting = entries
          .filter((e) => e.isIntersecting)
          .map((e) => Number(e.target.dataset.idx))
          .filter((n) => Number.isFinite(n));

        if (intersecting.length === 0) return;

        setVisibleWindow((prev) => {
          const allVisible = [...prev.allVisible ?? []];
          // Add this batch; we'll trim entries that have unmounted below.
          for (const i of intersecting) if (!allVisible.includes(i)) allVisible.push(i);
          if (allVisible.length === 0) return prev;
          const lowest = Math.min(...allVisible);
          const highest = Math.max(...allVisible);
          if (lowest === prev.lowest && highest === prev.highest) return prev;
          return { lowest, highest, allVisible };
        });
      },
      {
        // rootMargin so we sign a little before each card reaches the
        // viewport — keeps scrolling smooth without a long prefetch.
        rootMargin: "0px 0px 200px 0px",
        threshold: 0,
      },
    );

    for (const [idx, el] of rowRefs.current) observer.observe(el);

    return () => observer.disconnect();
  }, [brews.length, rowIds]);

  // Reactively sign any brew whose index falls inside the visible window
  // and isn't yet cached. Triggered by visibleWindow changes.
  useEffect(() => {
    if (isLoading) return;
    for (let i = 0; i < brews.length; i++) {
      if (!shouldSignOnLazy(i, visibleWindow.highest, visibleWindow.lowest)) continue;
      const brew = brews[i];
      const path = thumbLookupPath(brew);
      if (!path) continue;
      if (photoUrls[path]) continue;
      signPath(path, brew.thumb_path ? THUMB_BUCKET : PHOTO_BUCKET);
    }
  }, [visibleWindow, brews, photoUrls, signPath, isLoading]);

  // Keep the URLs of on-screen brews alive. A 15-minute thumb token would
  // otherwise break the list for anyone who leaves History open longer than
  // that — the short TTL is only safe because this re-signs ahead of expiry.
  useEffect(() => {
    if (isLoading) return undefined;

    const visiblePaths = brews
      .filter((_, i) => shouldSignOnLazy(i, visibleWindow.highest, visibleWindow.lowest))
      .map((b) => thumbLookupPath(b));

    const refresh = () => {
      const stale = pathsNeedingRefresh(photoUrls, visiblePaths, Date.now(), URL_REFRESH_SLACK_MS);
      for (const path of stale) {
        const brew = brews.find((b) => thumbLookupPath(b) === path);
        if (brew) signPath(path, brew.thumb_path ? THUMB_BUCKET : PHOTO_BUCKET);
      }
    };

    refresh();
    const timer = setInterval(refresh, 60 * 1000);
    return () => clearInterval(timer);
  }, [brews, visibleWindow, photoUrls, signPath, isLoading]);

  // Fetch the photo, then hand off to ShareSheet for aspect choice and preview.
  const handleShare = useCallback(async (brew) => {
    setSharingId(brew.id);
    setDeleteError(null);

    try {
      // Download through the SDK rather than pointing an <img> at the signed
      // URL: a Blob can't taint the canvas, so toBlob() is guaranteed to work.
      let photoBlob = null;
      if (brew.photo_path) {
        const { data, error: downloadError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .download(brew.photo_path);
        if (!downloadError) photoBlob = data;
        // A missing photo just means a text-only card, not a failed share.
      }
      setShareTarget({ brew, photoBlob });
    } catch (err) {
      logError("history.shareCard", err);
      setDeleteError(t("history.err.shareCard", { msg: t(errorMessageKey(err)) }));
    } finally {
      setSharingId(null);
    }
  }, []);

  const handleDelete = useCallback(async (brew) => {
    setDeletingId(brew.id);
    setDeleteError(null);

    // Delete the row first: it's the source of truth, and RLS guarantees you
    // can only remove your own. Doing the file first risks leaving a card with
    // a broken thumbnail if the row delete then fails.
    const { error: deleteError } = await supabase.from("brews").delete().eq("id", brew.id);

    if (deleteError) {
      logError("history.delete", deleteError);
      setDeleteError(t("history.err.delete", { msg: t(errorMessageKey(deleteError)) }));
      setDeletingId(null);
      return;
    }

    setBrews((prev) => prev.filter((b) => b.id !== brew.id));

    // Best-effort photo cleanup. The entry is already gone, which is what was
    // asked for — a leftover file is a storage-quota nuisance, not a broken
    // state, so warn rather than treating it as a failed delete.
    if (brew.photo_path) {
      const { error: storageError } = await supabase.storage
        .from(PHOTO_BUCKET)
        .remove([brew.photo_path]);

      if (storageError) {
        logError("history.photoLeft", storageError);
        setDeleteError(t("history.err.photoLeft", { msg: t(errorMessageKey(storageError)) }));
      }
    }

    // Same best-effort cleanup for the thumbnail in its own bucket.
    if (brew.thumb_path) {
      const { error: thumbError } = await supabase.storage
        .from(THUMB_BUCKET)
        .remove([brew.thumb_path]);

      if (thumbError) {
        logError("history.thumbLeft", thumbError);
          setDeleteError(t("history.err.thumbLeft", { msg: t(errorMessageKey(thumbError)) }));
      }
    }

    setDeletingId(null);
  }, []);

  if (isLoading) {
    return (
      <div
        className="flex items-center justify-center gap-2 py-16"
        style={{ fontFamily: MONO, fontSize: 12, color: TOKENS.inkFaint }}
      >
        <Loader2 size={14} className="animate-spin" />
        Loading brews…
      </div>
    );
  }

  if (brews.length === 0) {
    return (
      <div className="py-16 text-center">
        <Coffee size={22} style={{ color: TOKENS.rule }} className="mx-auto mb-3" />
        <p style={{ fontFamily: SERIF, fontSize: 14, color: TOKENS.inkFaint }}>
          {t("history.noBrews")}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[480px]">
      {/* One brew can't be filtered into anything useful — don't add the chrome. */}
      {brews.length > 1 && (
        <FilterBar
          brews={brews}
          method={method}
          setMethod={setMethod}
          query={query}
          setQuery={setQuery}
          minRating={minRating}
          setMinRating={setMinRating}
          onClear={clearFilters}
          active={filtersActive}
        />
      )}

      <div className="flex items-center justify-between mb-4">
        <span
          className="text-[10px] uppercase"
          style={{ fontFamily: MONO, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
        >
          {filtersActive
            ? t("history.countOf", { shown: visible.length, total: brews.length })
            : t("history.count", { n: brews.length })}
        </span>
        <span className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              const next = toggleExpandAll({ expandAll, expandedId });
              setExpandAll(next.expandAll);
              setExpandedId(next.expandedId);
            }}
            className="bl-press bl-quiet flex items-center gap-1.5 text-[10px] uppercase"
            style={{
              fontFamily: MONO,
              color: expandAll ? TOKENS.espresso : TOKENS.inkFaint,
              letterSpacing: "0.1em",
            }}
            aria-pressed={expandAll}
          >
            {expandAll ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            {expandAll ? t("history.collapseAll") : t("history.expandAll")}
          </button>
          <button
            type="button"
            onClick={() => {
              // Force a fresh sign of everything currently visible. Used when
              // the user thinks their thumbnails are stale (a 401 from a
              // signed-URL expiry, etc.). The cache reset triggers the
              // reactive signer on its next render.
              setPhotoUrls({});
            }}
            className="bl-press bl-quiet flex items-center gap-1.5 text-[10px] uppercase"
            style={{ fontFamily: MONO, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
          >
            <RefreshCw size={11} />
            {t("history.refresh")}
          </button>
        </span>
      </div>

      {visible.length === 0 ? (
        <p
          className="py-10 text-center text-[14px]"
          style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
        >
          {t("history.noMatch")}
        </p>
      ) : (
      <ul className="flex flex-col gap-3">
        {visible.map((brew, idx) => {
          const expanded = shouldExpand({ expandAll, expandedId }, brew.id);
          return (
            // The outer div is the IntersectionObserver sentinel, with the
            // row index baked in as a data attribute so the IO callback can
            // resolve back to the brew. The card itself remains the <li>.
            <div
              key={brew.id}
              data-idx={idx}
              ref={(el) => setRowRef(idx, el)}
            >
              <BrewCard
                brew={brew}
                photoUrl={lookupThumbUrl(photoUrls, brew)}
                expanded={expanded}
                onToggle={() => {
                  const next = tapCard({ expandAll, expandedId }, brew.id);
                  setExpandAll(next.expandAll);
                  setExpandedId(next.expandedId);
                }}
                onEdit={onEdit}
                onRepeat={onRepeat}
                onTimer={onTimer}
                onDelete={handleDelete}
                onShare={handleShare}
                deleting={deletingId === brew.id}
                sharing={sharingId === brew.id}
              />
            </div>
          );
        })}
      </ul>
      )}

      {deleteError && (
        <p
          className="mt-4 text-[14px]"
          style={{ fontFamily: SERIF, color: TOKENS.red }}
          role="alert"
        >
          {deleteError}
        </p>
      )}

      {shareTarget && (
        <ShareSheet
          brew={shareTarget.brew}
          photoBlob={shareTarget.photoBlob}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
}
