import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { TOKENS, SANS, MONO, SERIF } from "./tokens";
import {
  CARD_RATIOS,
  DEFAULT_RATIO,
  DEFAULT_TRANSFORM,
  MAX_ZOOM,
  decodePhoto,
  drawShareCard,
  ensureFonts,
  renderCardBlob,
  shareCardFilename,
  shareOrDownload,
} from "./shareCard";
import { t, useLang, brewName } from "./i18n";
import { track } from "./analytics";

const RATIO_KEYS = Object.keys(CARD_RATIOS);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Preview a brew's share card, choose an aspect, reposition the photo, then
 * hand it to the OS share sheet (or download it). Shared by the form and the
 * history list so the two entry points can't drift apart.
 */
export default function ShareSheet({ brew, photoBlob, onClose }) {
  // One funnel step per sheet opened, however long the user fiddles with the
  // crop before sending. A ref rather than `once: true` so a second share in
  // the same visit still counts.
  const openedTracked = useRef(false);
  useEffect(() => {
    if (openedTracked.current) return;
    openedTracked.current = true;
    track("share_opened");
  }, []);
  // Subscribing here re-renders the sheet (and redraws the card) on a
  // language change, since the card's own text is drawn from t().
  useLang();
  const [ratio, setRatio] = useState(DEFAULT_RATIO);
  const [transform, setTransform] = useState(DEFAULT_TRANSFORM);
  const [img, setImg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  // Mirrors travelRef for rendering. A ref alone wouldn't re-render the hint
  // text when zooming first unlocks panning.
  const [canPan, setCanPan] = useState(false);

  const canvasRef = useRef(null);
  // Pan travel from the last draw, in card pixels — needed to convert pointer
  // movement into normalised offsets.
  const travelRef = useRef({ maxOffsetX: 0, maxOffsetY: 0 });
  const dragRef = useRef(null);

  const { w: cardW, h: cardH } = CARD_RATIOS[ratio];

  // Decode the photo and load fonts once, not per redraw.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([ensureFonts(), decodePhoto(photoBlob)])
      .then(([, decoded]) => {
        if (cancelled) return;
        setImg(decoded);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [photoBlob]);

  // Redraw whenever anything visible changes. Synchronous and cheap enough to
  // run at pointer-move rate.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || loading) return;

    canvas.width = cardW;
    canvas.height = cardH;

    try {
      const { photo } = drawShareCard(canvas.getContext("2d"), brew, img, ratio, transform);
      travelRef.current = photo ?? { maxOffsetX: 0, maxOffsetY: 0 };

      // Sub-pixel travel isn't worth advertising as draggable.
      const next = Boolean(photo) && (photo.maxOffsetX > 0.5 || photo.maxOffsetY > 0.5);
      // React bails out when the value is unchanged, so this can't loop.
      setCanPan((prev) => (prev === next ? prev : next));
    } catch (err) {
      logError("share.draw", err);
      setError(t("share.err.draw", { msg: t(errorMessageKey(err)) }));
    }
  }, [brew, img, ratio, transform, loading, cardW, cardH]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handlePointerDown = (e) => {
    if (!img) return;
    const canvas = canvasRef.current;
    canvas.setPointerCapture(e.pointerId);
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      // The canvas is displayed smaller than the card, so pointer pixels must
      // be scaled up into card pixels before converting to an offset.
      scale: cardW / canvas.getBoundingClientRect().width,
    };
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;

    const { maxOffsetX, maxOffsetY } = travelRef.current;
    const dx = (e.clientX - drag.x) * drag.scale;
    const dy = (e.clientY - drag.y) * drag.scale;

    setTransform((t) => ({
      ...t,
      offsetX: maxOffsetX > 0 ? clamp(drag.offsetX + dx / maxOffsetX, -1, 1) : 0,
      offsetY: maxOffsetY > 0 ? clamp(drag.offsetY + dy / maxOffsetY, -1, 1) : 0,
    }));
  };

  const endDrag = (e) => {
    if (!dragRef.current) return;
    canvasRef.current?.releasePointerCapture?.(e.pointerId);
    dragRef.current = null;
  };

  const handleSend = useCallback(async () => {
    if (sending || loading) return;
    setSending(true);
    setError(null);
    setNotice(null);

    try {
      const blob = await renderCardBlob(brew, img, ratio, transform);
      const result = await shareOrDownload(
        blob,
        shareCardFilename(brew, ratio),
        `${brewName(brew)}${brew.bean_name ? ` · ${brew.bean_name}` : ""}`,
      );
      if (result === "downloaded") {
        setNotice(t("share.downloaded"));
        track("share_completed", { via: "download" });
      } else if (result === "shared") {
        track("share_completed", { via: "share" });
        onClose();
      }
      // 'cancelled' means the user dismissed the OS sheet: stay open so they
      // can adjust and try again rather than starting over.
    } catch (err) {
      logError("share.share", err);
      setError(t("share.err.share", { msg: t(errorMessageKey(err)) }));
    } finally {
      setSending(false);
    }
  }, [brew, img, ratio, transform, sending, loading, onClose]);

  const busy = loading || sending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(32,29,26,0.55)" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("share.title")}
    >
      <div
        className="w-full max-w-[380px] max-h-full flex flex-col rounded-sm overflow-hidden"
        style={{ background: TOKENS.card, border: `1px solid ${TOKENS.rule}` }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky within the dialog's own scroll container, so the close button
            stays reachable once the preview pushes the content past one
            screen. */}
        <div
          className="px-5 py-4 flex items-center justify-between shrink-0"
          style={{ borderBottom: `1px solid ${TOKENS.rule}`, background: TOKENS.card }}
        >
          <span
            className="text-[12px] uppercase tracking-[0.12em]"
            style={{ fontFamily: SANS, fontWeight: 700, color: TOKENS.ink }}
          >
            {t("share.title")}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("share.close")}
            className="bl-press bl-quiet"
            style={{ color: TOKENS.inkFaint }}
          >
            <X size={16} />
          </button>
        </div>

        {/* The scroll region. Everything between here and the footer can
            overflow; the footer is pinned so the Share button is always
            reachable without scrolling. */}
        <div className="px-5 py-5 overflow-y-auto flex-1 min-h-0">
          <div className="flex gap-2 mb-4">
            {RATIO_KEYS.map((key) => {
              const active = key === ratio;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRatio(key)}
                  className="bl-press bl-chip flex-1 py-2 rounded-sm text-left px-3"
                  style={{
                    border: `1px solid ${active ? TOKENS.espresso : TOKENS.rule}`,
                    background: active ? TOKENS.espressoSoft : "transparent",
                  }}
                >
                  <div
                    className="text-[12px]"
                    style={{
                      fontFamily: SANS,
                      fontWeight: 700,
                      color: active ? TOKENS.espresso : TOKENS.ink,
                    }}
                  >
                    {t(CARD_RATIOS[key].labelKey)}
                  </div>
                  <div
                    style={{
                      fontFamily: MONO,
                      fontSize: 10,
                      color: active ? TOKENS.espresso : TOKENS.inkFaint,
                    }}
                  >
                    {key}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Reserve the exact aspect so switching doesn't make the dialog jump.
              The width is capped so the tallest card (9:16) still fits on one
              screen: the cap converts to a width via the card's own ratio, so
              the height can never exceed it and the preview is never
              distorted. */}
          <div
            className="w-full mb-3 flex items-center justify-center overflow-hidden rounded-sm mx-auto"
            style={{
              width: `min(100%, calc(min(52vh, 560px) * ${cardW} / ${cardH}))`,
              aspectRatio: `${cardW} / ${cardH}`,
              background: TOKENS.paper,
              border: `1px solid ${TOKENS.rule}`,
            }}
          >
            {loading ? (
              <Loader2 size={18} className="animate-spin" style={{ color: TOKENS.inkFaint }} />
            ) : (
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="w-full h-full"
                style={{
                  // Only claim the gesture when the photo can actually move.
                  // Otherwise a drag on the card would pan the photo instead
                  // of scrolling the sheet, which is what made the Share
                  // button feel unreachable on a phone.
                  touchAction: canPan ? "none" : "auto",
                  cursor: canPan ? "grab" : "default",
                }}
              />
            )}
          </div>

          {img ? (
            <>
              <div className="flex items-center gap-3 mb-1">
                <span
                  className="shrink-0"
                  style={{ fontFamily: MONO, fontSize: 10, color: TOKENS.inkFaint, letterSpacing: "0.1em" }}
                >
                  {t("share.zoomLabel")}
                </span>
                <input
                  type="range"
                  min="1"
                  max={MAX_ZOOM}
                  step="0.01"
                  value={transform.scale}
                  onChange={(e) =>
                    setTransform((t) => ({ ...t, scale: parseFloat(e.target.value) }))
                  }
                  className="flex-1"
                  style={{ accentColor: TOKENS.espresso }}
                  aria-label={t("share.zoom")}
                />
                <button
                  type="button"
                  onClick={() => setTransform(DEFAULT_TRANSFORM)}
                  className="bl-press bl-quiet shrink-0 text-[10px] uppercase tracking-[0.08em]"
                  style={{ fontFamily: MONO, color: TOKENS.inkFaint, textDecoration: "underline" }}
                >
                  {t("share.reset")}
                </button>
              </div>
              <p
                className="mb-4 text-[12px]"
                style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}
              >
                {canPan ? t("share.dragHint") : t("share.zoomHint")}
              </p>
            </>
          ) : (
            <p
              className="mb-4 text-[12px]"
              style={{ fontFamily: SERIF, color: TOKENS.inkFaint, lineHeight: 1.5 }}
            >
              {t(CARD_RATIOS[ratio].noteKey)}
            </p>
          )}

          {error && (
            <p
              className="mb-4 text-[14px]"
              style={{ fontFamily: SERIF, color: TOKENS.red }}
              role="alert"
            >
              {error}
            </p>
          )}

          {notice && (
            <p className="mb-4 text-[14px]" style={{ fontFamily: SERIF, color: TOKENS.inkFaint }}>
              {notice}
            </p>
          )}
        </div>

        {/* Pinned footer — the Share button stays reachable no matter how tall
            the preview is or how far the sheet has been scrolled. */}
        <div
          className="px-5 py-4 shrink-0"
          style={{ borderTop: `1px solid ${TOKENS.rule}`, background: TOKENS.card }}
        >
          <button
            type="button"
            onClick={handleSend}
            disabled={busy}
            className="bl-press bl-solid w-full py-2.5 rounded-sm text-[12px] tracking-[0.08em] uppercase flex items-center justify-center gap-2"
            style={{
              fontFamily: SANS,
              fontWeight: 700,
              background: TOKENS.espresso,
              color: TOKENS.card,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? "default" : "pointer",
            }}
          >
            {sending && <Loader2 size={13} className="animate-spin" />}
            {sending ? t("share.sharing") : t("share.shareCard")}
          </button>
        </div>
      </div>
    </div>
  );
}
