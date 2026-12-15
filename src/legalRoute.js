// Which legal page a URL path asks for. Kept apart from the page component so
// it can be tested without a DOM, and so the router in main.jsx stays a
// one-liner.
//
// Indonesian paths are accepted because the app is bilingual and a shared link
// should read in the reader's own language; both map to the same page and the
// copy follows the language switch.

export function legalPage(pathname = "/") {
  const p = String(pathname).replace(/\/+$/, "").toLowerCase() || "/";
  if (p === "/privacy" || p === "/privasi" || p === "/kebijakan-privasi") return "privacy";
  if (p === "/terms" || p === "/ketentuan" || p === "/syarat-ketentuan") return "terms";
  return null;
}
