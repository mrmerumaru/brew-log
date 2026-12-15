import React, { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { TOKENS, SANS, SERIF, MONO } from "./tokens";
import { t, useLang, getLang } from "./i18n";
import { LEGAL, LEGAL_UPDATED } from "./legalContent";
import LanguageToggle from "./LanguageToggle";

// A standalone page rather than a view inside App: it has to render for a
// signed-out visitor (Google's OAuth review fetches this URL without a
// session), and it must not depend on Supabase being reachable.
export default function Legal({ page }) {
  useLang();
  const lang = getLang();
  const doc = LEGAL[lang]?.[page] ?? LEGAL.en[page];
  const other = page === "privacy" ? "terms" : "privacy";
  const otherDoc = LEGAL[lang]?.[other] ?? LEGAL.en[other];

  useEffect(() => {
    const previous = document.title;
    document.title = `${doc.title} · Brew Log`;
    return () => {
      document.title = previous;
    };
  }, [doc.title]);

  return (
    <div style={{ background: TOKENS.paper, minHeight: "100vh" }} className="bl-paper w-full flex flex-col items-center py-8 px-4">
      <div className="w-full max-w-[620px]">
        <div className="flex items-center justify-between mb-8">
          <a
            href="/"
            className="bl-press bl-quiet inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.1em]"
            style={{ fontFamily: MONO, color: TOKENS.inkFaint }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            {t("legal.back")}
          </a>
          <LanguageToggle />
        </div>

        <h1 style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 34, color: TOKENS.ink, letterSpacing: "0.01em" }}>
          {doc.title}
        </h1>
        <p className="mt-2 text-[11px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: TOKENS.inkFaint }}>
          {t("legal.updated", { date: LEGAL_UPDATED[lang] ?? LEGAL_UPDATED.en })}
        </p>

        <p className="mt-6" style={{ fontFamily: SANS, fontSize: 15, lineHeight: 1.65, color: TOKENS.ink }}>
          {doc.intro}
        </p>

        {doc.sections.map((s, i) => (
          <section key={s.h} className="mt-8">
            <h2
              className="flex items-baseline gap-2"
              style={{ fontFamily: SANS, fontWeight: 600, fontSize: 16, color: TOKENS.ink }}
            >
              <span style={{ fontFamily: MONO, fontSize: 11, color: TOKENS.caramel, letterSpacing: "0.08em" }}>
                {String(i + 1).padStart(2, "0")}
              </span>
              {s.h}
            </h2>
            {s.p.map((para, j) => (
              <p
                key={j}
                className="mt-2"
                style={{ fontFamily: SANS, fontSize: 14.5, lineHeight: 1.65, color: TOKENS.inkFaint }}
              >
                {para}
              </p>
            ))}
          </section>
        ))}

        <div
          className="mt-12 pt-6 flex items-center justify-between"
          style={{ borderTop: `1px solid ${TOKENS.rule}` }}
        >
          <a
            href={`/${other}`}
            className="text-[12px] underline underline-offset-2"
            style={{ fontFamily: SANS, color: TOKENS.inkFaint }}
          >
            {otherDoc.title}
          </a>
          <span className="text-[11px]" style={{ fontFamily: MONO, color: TOKENS.inkFaint }}>
            © {new Date().getFullYear()} The One Brew Log
          </span>
        </div>
      </div>
    </div>
  );
}
