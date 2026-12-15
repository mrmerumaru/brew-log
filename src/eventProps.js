// Funnel-event properties, trimmed to something that is safe to store.
//
// Events go to a table anybody with the anon key can insert into, so the rule
// is: primitives only, strings capped, nothing free-form from the user. A
// brew's notes or a bean name must never end up here — that is exactly the
// kind of data the privacy policy promises stays in the brew row.

const MAX_KEYS = 8;
const MAX_STRING = 60;

export function cleanProps(props) {
  if (!props || typeof props !== "object") return {};
  const out = {};
  let n = 0;
  for (const [key, value] of Object.entries(props)) {
    if (n >= MAX_KEYS) break;
    if (!/^[a-z][a-zA-Z0-9_]{0,29}$/.test(key)) continue;
    if (typeof value === "string") {
      const v = value.trim().slice(0, MAX_STRING);
      if (v) {
        out[key] = v;
        n += 1;
      }
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
      n += 1;
    } else if (typeof value === "boolean") {
      out[key] = value;
      n += 1;
    }
  }
  return out;
}
