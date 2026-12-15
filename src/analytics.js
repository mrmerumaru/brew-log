// Funnel events: app opened → signed in → first brew saved → card shared.
//
// Page views are handled by Vercel Web Analytics (<Analytics /> in main.jsx).
// Custom events there are a Pro-plan feature, so the funnel itself is written
// to our own Supabase table (`app_events`, supabase/011-app-events.sql) instead — no extra
// account, no third party, and one query in the SQL editor gives the numbers.
//
// Rules:
//   * never throw — analytics must not be able to break a save or a share
//   * never send user text (see eventProps.js for the trimming)
//   * safe to call before the migration exists: the insert fails quietly and
//     the app carries on
import { supabase } from "./supabaseClient";
import { cleanProps } from "./eventProps";

const ANON_KEY = "brew-log:anon:v1";

function anonId() {
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id =
        (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).slice(
          0,
          36,
        );
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

const seen = new Set();

/**
 * Record a funnel event. `once: true` fires at most once per page load, for
 * events that describe a visit rather than an action (opening the app).
 */
export function track(name, props = {}, { once = false } = {}) {
  try {
    if (once) {
      if (seen.has(name)) return;
      seen.add(name);
    }
    const row = { name: String(name).slice(0, 40), props: cleanProps(props), anon_id: anonId() };
    const write = supabase.from("app_events").insert(row);
    // Supabase's builder is a thenable, not a full promise — pass both
    // handlers to then() rather than chaining .catch().
    if (write && typeof write.then === "function") {
      write.then(
        ({ error } = {}) => {
          if (error) console.info("analytics: not recorded —", error.message);
        },
        () => {},
      );
    }
  } catch {
    /* ignore */
  }
}

// Test seam: lets a unit test check the once-per-load rule without a browser.
export function __resetTrackedForTests() {
  seen.clear();
}
