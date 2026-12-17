import React, { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { supabase } from "./supabaseClient";
import { TOKENS, SANS, SERIF } from "./tokens";
import { APP_ICON } from "./env";
import LanguageToggle from "./LanguageToggle";
import { t, useLang } from "./i18n";
import { errorMessageKey, logError } from "./errors";
import { track } from "./analytics";

// Google's brand mark. Inline rather than a remote asset so it works offline
// and can't be blocked.
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

// Two ways in, both passwordless:
//   * Google — one tap for people already signed into Google
//   * Email — a one-time sign-in link. Added so the app does not depend on
//     Google's OAuth consent screen being published (which caps it at 100 test
//     users), and so somebody without a Google account can still keep brews.
// Supabase's built-in mailer allows only a couple of messages an hour, so real
// traffic needs custom SMTP (Resend) set in Supabase → Auth → SMTP.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  // Own subscription: Login is rendered by App's shell, and reading the
  // language here keeps it correct even if that ever changes.
  useLang();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [email, setEmail] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState(null);
  const [emailError, setEmailError] = useState(null);
  const [guestLoading, setGuestLoading] = useState(false);
  const [guestError, setGuestError] = useState(null);

  const handleGoogle = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    track("signin_started", { provider: "google" });

    // This navigates away to Google on success, so there's no success branch —
    // only a failure to start the flow leaves us on this page.
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });

    if (oauthError) {
      logError("login.oauth", oauthError);
      setError(t(errorMessageKey(oauthError)));
      setLoading(false);
    }
  };

  const handleEmail = async (e) => {
    e.preventDefault();
    if (emailSending) return;
    const address = email.trim();
    if (!EMAIL_SHAPE.test(address)) {
      setEmailError(t("login.emailInvalid"));
      return;
    }
    setEmailSending(true);
    setEmailError(null);
    setError(null);
    track("signin_started", { provider: "email" });

    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: window.location.origin },
    });

    if (sendError) {
      logError("login.email", sendError);
      const rateLimited =
        sendError.status === 429 || /rate limit|only request this after|too many/i.test(sendError.message || "");
      setEmailError(t(rateLimited ? "login.emailRate" : errorMessageKey(sendError)));
      setEmailSending(false);
      return;
    }
    setEmailSentTo(address);
    setEmailSending(false);
  };

  const resetEmail = () => {
    setEmailSentTo(null);
    setEmailError(null);
  };

  // Guest mode. Supabase creates a real user with no identity, so RLS and every
  // query work unchanged; the catch is that the log is reachable only from this
  // browser until the guest links an identity (see GuestBanner).
  const handleGuest = async () => {
    if (guestLoading) return;
    setGuestLoading(true);
    setGuestError(null);
    setError(null);
    track("guest_started");

    const { error: anonError } = await supabase.auth.signInAnonymously();

    if (anonError) {
      logError("login.guest", anonError);
      setGuestError(t("login.guestUnavailable"));
      setGuestLoading(false);
    }
    // Success needs no branch: App's auth listener swaps the screen.
  };

  return (
    <div className="w-full max-w-[360px] flex flex-col items-center text-center">
      {/* Reachable before sign-in: App renders Login instead of the header, so
          a Bahasa-only reader would otherwise have to get through an English
          screen to find the setting. */}
      <div className="w-full flex justify-end mb-2">
        <LanguageToggle />
      </div>
      <img
        src={APP_ICON}
        alt=""
        width={52}
        height={52}
        className="rounded-[14px] shrink-0"
        style={{ boxShadow: "0 10px 28px -14px rgba(28,28,28,0.45)" }}
      />

      <div
        className="mt-4"
        style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 26, color: TOKENS.ink, letterSpacing: "0.01em" }}
      >
        Brew Log
      </div>
      <p className="mt-1.5" style={{ fontFamily: SANS, fontSize: 13, color: TOKENS.inkFaint }}>
        {t("login.tagline")}
      </p>

      <h1 className="mt-16" style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 32, color: TOKENS.ink }}>
        {t("login.heading")}
      </h1>
      <p
        className="mt-3"
        style={{ fontFamily: SANS, fontSize: 14, color: TOKENS.inkFaint, lineHeight: 1.55, maxWidth: 340 }}
      >
        {t("login.blurb")}
      </p>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="bl-press mt-11 w-full py-[15px] rounded-full flex items-center justify-center gap-2.5"
        style={{
          fontFamily: SANS,
          fontWeight: 600,
          fontSize: 15,
          background: TOKENS.card,
          color: TOKENS.ink,
          border: `1px solid ${TOKENS.rule}`,
          opacity: loading ? 0.6 : 1,
          cursor: loading ? "default" : "pointer",
        }}
      >
        {loading ? <Loader2 size={18} className="animate-spin" /> : <GoogleMark />}
        {t("login.google")}
      </button>
      <p className="mt-[18px]" style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.inkFaint }}>
        {t("login.googleNote")}
      </p>

      {error && (
        <p className="mt-4 text-[14px]" style={{ fontFamily: SANS, color: TOKENS.red }} role="alert">
          {error}
        </p>
      )}

      <div className="w-full flex items-center gap-3 my-7" aria-hidden="true">
        <span className="flex-1" style={{ height: 1, background: TOKENS.rule }} />
        <span style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.inkFaint }}>{t("login.or")}</span>
        <span className="flex-1" style={{ height: 1, background: TOKENS.rule }} />
      </div>

      {emailSentTo ? (
        <div className="w-full" role="status">
          <p style={{ fontFamily: SANS, fontSize: 14, color: TOKENS.ink, lineHeight: 1.55 }}>
            {t("login.emailSent", { email: emailSentTo })}
          </p>
          <p className="mt-2" style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.inkFaint, lineHeight: 1.5 }}>
            {t("login.emailHint")}
          </p>
          <button
            type="button"
            onClick={resetEmail}
            className="bl-quiet mt-4 text-[12px] underline underline-offset-2"
            style={{ fontFamily: SANS, color: TOKENS.inkFaint }}
          >
            {t("login.emailChange")}
          </button>
        </div>
      ) : (
        <form onSubmit={handleEmail} className="w-full text-left" noValidate>
          <label
            className="text-[10px] uppercase tracking-[0.1em]"
            htmlFor="login-email"
            style={{ fontFamily: SANS, fontWeight: 600, color: TOKENS.inkFaint }}
          >
            {t("login.emailLabel")}
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(null);
            }}
            placeholder={t("login.emailPlaceholder")}
            className="bl-input w-full bg-transparent outline-none pb-1.5 text-[14px] mt-1"
            style={{ fontFamily: SANS, color: TOKENS.ink }}
          />
          <button
            type="submit"
            disabled={emailSending}
            className="bl-press bl-solid mt-4 w-full py-[15px] rounded-full flex items-center justify-center gap-2.5"
            style={{
              fontFamily: SANS,
              fontWeight: 600,
              fontSize: 15,
              background: TOKENS.espresso,
              color: TOKENS.card,
              opacity: emailSending ? 0.6 : 1,
              cursor: emailSending ? "default" : "pointer",
            }}
          >
            {emailSending ? <Loader2 size={18} className="animate-spin" /> : <Mail size={17} aria-hidden="true" />}
            {emailSending ? t("login.emailSending") : t("login.emailButton")}
          </button>
          <p className="mt-2.5 text-center" style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.inkFaint }}>
            {t("login.emailNote")}
          </p>
          {emailError && (
            <p className="mt-3 text-[13px] text-center" style={{ fontFamily: SANS, color: TOKENS.red }} role="alert">
              {emailError}
            </p>
          )}
        </form>
      )}

      <button
        type="button"
        onClick={handleGuest}
        disabled={guestLoading}
        className="bl-quiet mt-9 text-[13px] underline underline-offset-2"
        style={{
          fontFamily: SANS,
          color: TOKENS.inkFaint,
          opacity: guestLoading ? 0.6 : 1,
          cursor: guestLoading ? "default" : "pointer",
        }}
      >
        {t("login.guestButton")}
      </button>
      <p
        className="mt-2"
        style={{ fontFamily: SANS, fontSize: 12, color: TOKENS.inkFaint, lineHeight: 1.5, maxWidth: 320 }}
      >
        {t("login.guestNote")}
      </p>
      {guestError && (
        <p className="mt-3 text-[13px]" style={{ fontFamily: SANS, color: TOKENS.red }} role="alert">
          {guestError}
        </p>
      )}

      <div className="mt-12 flex items-center gap-4 text-[11px]" style={{ fontFamily: SANS, color: TOKENS.inkFaint }}>
        <a href="/privacy" className="underline underline-offset-2">
          {t("app.privacy")}
        </a>
        <a href="/terms" className="underline underline-offset-2">
          {t("app.terms")}
        </a>
      </div>
    </div>
  );
}
