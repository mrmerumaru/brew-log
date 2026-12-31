import { daysOffRoast, num } from "./brew";

// --- Bag state --------------------------------------------------------------
//
// A bag is the physical packet of beans: roastery/name, origin, process, roast
// level, roast date and how many grams it started with. Everything else the
// app shows about it is derived from those numbers plus the brews linked to it
// (brews.bag_id) — see the header of 013-bags.sql for why.

// Round to one decimal — doses are recorded in tenths of a gram, and floating
// point sums like 18.3 + 18.3 otherwise print 36.599999999999994.
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** The bean fields a bag fills in on the brew form. */
export function bagFieldsFromBag(bag) {
  return {
    beanName: bag?.bean_name ?? "",
    origin: bag?.origin ?? "",
    process: bag?.process ?? "",
    roast: bag?.roast_level ?? "",
    roastDate: bag?.roast_date ?? "",
  };
}

/** Display name for a bag: the roastery/lot, falling back to origin. */
export function bagName(bag) {
  const name = bag?.bean_name?.trim();
  if (name) return name;
  const parts = [bag?.origin?.trim(), bag?.process?.trim()].filter(Boolean);
  return parts.length ? parts.join(" · ") : "";
}

/** Total dose, in grams, of every brew linked to this bag. */
export function bagUsedGrams(bagId, brews) {
  if (!bagId) return 0;
  const total = (Array.isArray(brews) ? brews : []).reduce((sum, b) => {
    if (b?.bag_id !== bagId) return sum;
    const dose = num(b?.dose_g);
    return dose == null ? sum : sum + dose;
  }, 0);
  return round1(total);
}

/**
 * What's left in the bag. Never negative — a brew written with a bigger dose
 * than what remained shows the bag as empty (remainingG 0), not in debt.
 *
 * `brews` is the full fetch the app already holds; filtering by bag_id in
 * memory avoids a per-bag query and stays correct the moment a brew's dose is
 * edited or the brew is deleted.
 */
export function bagSummary(bag, brews) {
  const sizeG = num(bag?.size_g) ?? 0;
  const usedG = bagUsedGrams(bag?.id, brews);
  const remainingG = Math.max(0, round1(sizeG - usedG));
  const remainingPct = sizeG > 0 ? Math.min(100, (remainingG / sizeG) * 100) : 0;
  const brewCount = (Array.isArray(brews) ? brews : []).filter(
    (b) => b?.bag_id === bag?.id,
  ).length;

  return {
    sizeG,
    usedG,
    remainingG,
    remainingPct,
    brewCount,
    empty: remainingG <= 0,
    // A bag at a fifth or less is nearly done: time to buy the next one
    // before a brew morning arrives with nothing to grind.
    nearlyEmpty: sizeG > 0 && remainingG > 0 && remainingG / sizeG <= 0.2,
  };
}

/** Bags with something left, in their original order — the brew-form picker. */
export function bagsWithBeans(bags, brews) {
  return (Array.isArray(bags) ? bags : []).filter(
    (b) => bagSummary(b, brews).remainingG > 0,
  );
}

// --- Freshness --------------------------------------------------------------
//
// Days off roast is the number coffee people actually plan around. The bands
// are deliberately coarse: "resting" while CO2 is still heavy and the cup
// tastes flat (first days), "good" through the first month, and "past" once a
// bag has been open long enough that aromatics are fading. Roast level shifts
// the edges a little in real life (light roasts keep longer), so these are
// nudges, not a verdict — the exact day count is shown alongside.

export const REST_DAYS = 4;
export const PAST_DAYS = 30;

export function bagFreshness(roastDate, now = new Date()) {
  const days = daysOffRoast(roastDate, now);
  if (days == null) return null;
  if (days < REST_DAYS) return { days, state: "resting" };
  if (days <= PAST_DAYS) return { days, state: "good" };
  return { days, state: "past" };
}

// --- Sorting ----------------------------------------------------------------
//
// Active bags first so the picker and the list are about what's in the
// cupboard; used-up ones sink to the bottom to be tidied away.

export function sortBags(bags, brews) {
  const list = Array.isArray(bags) ? bags : [];
  const active = [];
  const empty = [];
  for (const bag of list) {
    (bagSummary(bag, brews).empty ? empty : active).push(bag);
  }
  return [...active, ...empty];
}
