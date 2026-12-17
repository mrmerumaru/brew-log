import React, { useState } from "react";
import { supabase } from "./supabaseClient";
import { TOKENS, SANS, MONO } from "./tokens";
import { t, useLang } from "./i18n";
import { track } from "./analytics";
import { logError } from "./errors";

// Set when a guest taps "Save my log", read once they come back from Google as
// a permanent user. linkIdentity keeps the same user id, so the brews they
// logged as a guest are already theirs — the flag only exists so the funnel can
// tell "guest converted" apart from "someone who was always signed in".
export const GUEST_PENDING_KEY = "brew-log:guest-pending";

// The one thing a guest's screen has to say out loud: this log exists on this
// device and nowhere else. Shown as a banner rather than a modal so it can be
// ignored by someone who just wants to log a cup.
export default function GuestBanner() {
  useLang();
  const [linking, setLinking] = useState(false);
  const [failed, setFailed] = useState(false);

  const keepLog = async () => {
    if (linking) return;
    setLinking(true);
    setFailed(false);
    track("guest_link_started", { provider: "google" });

    // Navigates away to Google on success; only a failure to start the flow
    // lands back here. Linking (rather than signing in) is what carries the
    // guest's brews across — signing in would create a second user and orphan
    // the log.
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });

    if (error) {
      logError("guest.link", error);
      setFailed(true);
      setLinking(false);
      return;
    }
    try {
      localStorage.setItem(GUEST_PENDING_KEY, "1");
    } catch {
      // Storage can be blocked (private mode, cookie settings). The conversion
      // itself doesn't depend on this flag, only the reported number does.
    }
  };

  return (
    <div className="w-full max-w-[480px] mb-5">
      <div
        className="rounded-xl px-4 py-3"
        style={{ background: TOKENS.espressoSoft, border: `1px solid ${TOKENS.rule}` }}
      >
        <div
          style={{
            fontFamily: MONO,
            fontSize: 10,
            fontWeight: 600,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: TOKENS.espresso,
          }}
        >
          {t("app.guestTitle")}
        </div>
        <p
          className="mt-1.5"
          style={{ fontFamily: SANS, fontSize: 12.5, lineHeight: 1.5, color: TOKENS.inkFaint }}
        >
          {t("app.guestBody")}
        </p>
        <button
          type="button"
          onClick={keepLog}
          disabled={linking}
          className="bl-press bl-solid mt-3 px-4 py-2 rounded-full text-[12px]"
          style={{
            fontFamily: SANS,
            fontWeight: 600,
            background: TOKENS.espresso,
            color: TOKENS.card,
            opacity: linking ? 0.6 : 1,
            cursor: linking ? "default" : "pointer",
          }}
        >
          {linking ? t("app.guestKeeping") : t("app.guestKeep")}
        </button>
        {failed && (
          <p className="mt-2.5" style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.red }} role="alert">
            {t("app.guestFailed")}
          </p>
        )}
      </div>
    </div>
  );
}
