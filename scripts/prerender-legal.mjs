// Pre-renders /privacy and /terms to real HTML files in dist/.
//
// Why not leave it to the React app: the OAuth review fetches these URLs and
// looks at what comes back. The SPA shell has an empty <div id="root">, so a
// plain fetch shows nothing — no depend on a JS-capable reader. These files
// carry both languages, switch with the same storage key the app uses, and need
// no script to be readable (the toggle is just progressive enhancement).
//
// Run after `vite build` (wired into the build script).

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LEGAL, LEGAL_UPDATED } from "../src/legalContent.js";
import { STRINGS } from "../src/i18n.js";

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
const LANG_KEY = "brew-log:lang:v1"; // must match STORAGE_KEY in src/i18n.js

const TOKENS = {
  paper: "#F0EBDD",
  card: "#FBF9F3",
  ink: "#1C1C1C",
  inkFaint: "#4A3527",
  rule: "#D3C6A7",
  espresso: "#2B1F1A",
  caramel: "#C87832",
};
const SANS = "'Poppins', system-ui, sans-serif";
const SERIF = "'Playfair Display', Georgia, serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const s = (lang, key, vars = {}) => {
  let out = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, v);
  return out;
};

// Same content the in-app page renders; the shape (title, intro, sections of
// {h, p}) is identical in both languages so nothing here branches on language.
const article = (lang, page) => {
  const doc = LEGAL[lang][page];
  const other = page === "privacy" ? "terms" : "privacy";
  const otherTitle = s(lang, other === "privacy" ? "app.privacy" : "app.terms");
  const sections = doc.sections
    .map(
      (sec, i) => `
      <section>
        <h2><span class="num">${String(i + 1).padStart(2, "0")}</span>${esc(sec.h)}</h2>
        ${sec.p.map((p) => `<p>${esc(p)}</p>`).join("\n        ")}
      </section>`,
    )
    .join("");
  return `<article lang="${lang}" data-page="${page}" data-other="${other}">
      <h1>${esc(doc.title)}</h1>
      <p class="updated">${esc(s(lang, "legal.updated", { date: LEGAL_UPDATED[lang] }))}</p>
      <p class="intro">${esc(doc.intro)}</p>${sections}
      <p class="cross"><a href="/${other}">${esc(otherTitle)}</a></p>
    </article>`;
};

const PAGE_LABEL = { privacy: { en: "Privacy Policy", id: "Kebijakan Privasi" }, terms: { en: "Terms of Use", id: "Ketentuan Penggunaan" } };

const clientJs = `(function () {
  var KEY = ${JSON.stringify(LANG_KEY)};
  var COPY = ${JSON.stringify({ back: { en: s("en", "legal.back"), id: s("id", "legal.back") }, privacy: { en: s("en", "app.privacy"), id: s("id", "app.privacy") }, terms: { en: s("en", "app.terms"), id: s("id", "app.terms") } })};
  var LABEL = ${JSON.stringify(PAGE_LABEL)};
  var kind = document.querySelector("article").getAttribute("data-page");
  function pick() {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    if (saved === "en" || saved === "id") return saved;
    return (navigator.language || "en").toLowerCase().indexOf("id") === 0 ? "id" : "en";
  }
  function apply(lang) {
    document.documentElement.lang = lang;
    document.title = LABEL[kind][lang] + " · Brew Log";
    document.querySelectorAll("article").forEach(function (a) {
      a.hidden = a.getAttribute("lang") !== lang;
    });
    document.querySelectorAll("[data-lang-btn]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-lang-btn") === lang ? "true" : "false");
    });
    document.querySelectorAll("[data-t]").forEach(function (el) {
      el.textContent = COPY[el.getAttribute("data-t")][lang];
    });
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-lang-btn]");
    if (!btn) return;
    var lang = btn.getAttribute("data-lang-btn");
    try { localStorage.setItem(KEY, lang); } catch (err) {}
    apply(lang);
  });
  apply(pick());
})();
`;

const page = (kind) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(PAGE_LABEL[kind].en)} · Brew Log</title>
<meta name="description" content="${esc(LEGAL.en[kind].intro.slice(0, 155))}">
<meta name="theme-color" content="${TOKENS.paper}">
<link rel="icon" href="/favicon-32.png">
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: ${TOKENS.paper}; color: ${TOKENS.ink};
    font-family: ${SANS}; font-size: 15px; line-height: 1.65;
    padding: 32px 16px 64px; -webkit-font-smoothing: antialiased; }
  .wrap { width: 100%; max-width: 620px; margin: 0 auto; }
  .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 32px; }
  .top a { font-family: ${MONO}; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase;
    color: ${TOKENS.inkFaint}; text-decoration: none; }
  .top a:hover { text-decoration: underline; }
  .lang { display: flex; border: 1px solid ${TOKENS.rule}; border-radius: 999px; overflow: hidden; }
  .lang button { font-family: ${MONO}; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 4px 10px; background: transparent; border: 0; color: ${TOKENS.inkFaint}; cursor: pointer; }
  .lang button[aria-pressed="true"] { background: ${TOKENS.espresso}; color: ${TOKENS.card}; }
  h1 { font-family: ${SERIF}; font-weight: 700; font-size: 34px; letter-spacing: 0.01em; margin: 0; }
  .updated { font-family: ${MONO}; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase;
    color: ${TOKENS.inkFaint}; margin: 8px 0 0; }
  .intro { margin: 24px 0 0; }
  section { margin-top: 32px; }
  h2 { font-family: ${SANS}; font-weight: 600; font-size: 16px; margin: 0 0 8px; display: flex; align-items: baseline; gap: 8px; }
  .num { font-family: ${MONO}; font-weight: 400; font-size: 11px; letter-spacing: 0.08em; color: ${TOKENS.caramel}; }
  section p { margin: 0 0 8px; }
  .cross { margin-top: 40px; font-size: 12px; }
  .cross a, .foot a { color: ${TOKENS.inkFaint}; }
  .foot { display: flex; gap: 16px; justify-content: center; margin-top: 40px; font-size: 11px; color: ${TOKENS.inkFaint}; }
  article[hidden] { display: none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <a href="/">← <span data-t="back">${esc(s("en", "legal.back"))}</span></a>
    <div class="lang" role="group" aria-label="Language">
      <button type="button" data-lang-btn="en" aria-pressed="true">EN</button>
      <button type="button" data-lang-btn="id" aria-pressed="false">ID</button>
    </div>
  </div>
  ${article("en", kind)}
  ${article("id", kind)}
  <div class="foot">
    <a href="/privacy" data-t="privacy">${esc(s("en", "app.privacy"))}</a>
    <a href="/terms" data-t="terms">${esc(s("en", "app.terms"))}</a>
  </div>
</div>
<script src="/legal.js" defer></script>
</body>
</html>
`;

mkdirSync(DIST, { recursive: true });
writeFileSync(resolve(DIST, "legal.js"), clientJs, "utf8");
for (const kind of ["privacy", "terms"]) {
  writeFileSync(resolve(DIST, `${kind}.html`), page(kind), "utf8");
  console.log(`prerendered ${kind}.html`);
}
