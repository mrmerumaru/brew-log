import { describe, it, expect } from "vitest";
import {
  PAST_DAYS,
  REST_DAYS,
  bagFieldsFromBag,
  bagFreshness,
  bagName,
  bagSummary,
  bagUsedGrams,
  bagsWithBeans,
  sortBags,
} from "./bagInventory";

const bag = (over = {}) => ({
  id: "bag-1",
  bean_name: "Finca El Roble",
  origin: "Colombia",
  process: "Washed",
  roast_level: "Light",
  roast_date: "2026-12-01",
  size_g: 250,
  ...over,
});

const brew = (over = {}) => ({
  id: "brew-1",
  bag_id: "bag-1",
  dose_g: 18,
  ...over,
});

describe("bagFieldsFromBag", () => {
  it("maps a bag onto the brew form's bean fields", () => {
    expect(bagFieldsFromBag(bag())).toEqual({
      beanName: "Finca El Roble",
      origin: "Colombia",
      process: "Washed",
      roast: "Light",
      roastDate: "2026-12-01",
    });
  });

  it("hands back blanks for a sparse or missing bag", () => {
    expect(bagFieldsFromBag({})).toEqual({
      beanName: "",
      origin: "",
      process: "",
      roast: "",
      roastDate: "",
    });
    expect(bagFieldsFromBag(null).beanName).toBe("");
  });
});

describe("bagName", () => {
  it("prefers the roastery/lot over the origin", () => {
    expect(bagName(bag())).toBe("Finca El Roble");
  });

  it("falls back to origin and process when the name is blank", () => {
    expect(bagName(bag({ bean_name: "  " }))).toBe("Colombia · Washed");
    expect(bagName(bag({ bean_name: "", origin: "Colombia", process: null }))).toBe("Colombia");
    expect(bagName({})).toBe("");
  });
});

describe("bagUsedGrams", () => {
  it("adds the doses of brews linked to this bag only", () => {
    const brews = [
      brew({ id: "a", dose_g: 18 }),
      brew({ id: "b", dose_g: 15.5 }),
      brew({ id: "c", dose_g: 20, bag_id: "other-bag" }),
      brew({ id: "d", dose_g: 18, bag_id: null }),
    ];
    expect(bagUsedGrams("bag-1", brews)).toBe(33.5);
  });

  it("rounds to a tenth of a gram instead of showing float noise", () => {
    const brews = [brew({ dose_g: 18.3 }), brew({ dose_g: 18.3 })];
    expect(bagUsedGrams("bag-1", brews)).toBe(36.6);
  });

  it("ignores a brew with no dose recorded", () => {
    expect(bagUsedGrams("bag-1", [brew({ dose_g: null }), brew({ dose_g: 18 })])).toBe(18);
  });

  it("returns zero for no bag id or no brews", () => {
    expect(bagUsedGrams(null, [brew()])).toBe(0);
    expect(bagUsedGrams("bag-1", undefined)).toBe(0);
  });
});

describe("bagSummary", () => {
  it("subtracts the linked doses from the bag size", () => {
    const s = bagSummary(bag({ size_g: 250 }), [
      brew({ dose_g: 18 }),
      brew({ dose_g: 18 }),
      brew({ dose_g: 18 }),
    ]);
    expect(s.sizeG).toBe(250);
    expect(s.usedG).toBe(54);
    expect(s.remainingG).toBe(196);
    expect(s.remainingPct).toBeCloseTo(78.4, 1);
    expect(s.brewCount).toBe(3);
    expect(s.empty).toBe(false);
    expect(s.nearlyEmpty).toBe(false);
  });

  it("never goes negative when the doses exceed the bag", () => {
    const s = bagSummary(bag({ size_g: 100 }), [brew({ dose_g: 18 }), brew({ dose_g: 90 })]);
    expect(s.usedG).toBe(108);
    expect(s.remainingG).toBe(0);
    expect(s.remainingPct).toBe(0);
    expect(s.empty).toBe(true);
    expect(s.nearlyEmpty).toBe(false);
  });

  it("flags a bag at a fifth or less as nearly empty, not above it", () => {
    const at = bagSummary(bag({ size_g: 250 }), [brew({ dose_g: 50 }), brew({ dose_g: 150 })]);
    expect(at.remainingG).toBe(50);
    expect(at.nearlyEmpty).toBe(true);

    const above = bagSummary(bag({ size_g: 250 }), [brew({ dose_g: 40 }), brew({ dose_g: 159 })]);
    expect(above.remainingG).toBe(51);
    expect(above.nearlyEmpty).toBe(false);
  });

  it("treats a bag whose brews all belong elsewhere as untouched", () => {
    const s = bagSummary(bag(), [brew({ bag_id: "other-bag" }), brew({ bag_id: null })]);
    expect(s.usedG).toBe(0);
    expect(s.remainingG).toBe(250);
    expect(s.brewCount).toBe(0);
  });
});

describe("bagsWithBeans", () => {
  it("keeps only bags with something left", () => {
    const full = bag({ id: "full", size_g: 250 });
    const empty = bag({ id: "empty", size_g: 250 });
    const brews = [brew({ bag_id: "empty", dose_g: 250 })];
    expect(bagsWithBeans([full, empty], brews).map((b) => b.id)).toEqual(["full"]);
    expect(bagsWithBeans(undefined, brews)).toEqual([]);
  });
});

describe("bagFreshness", () => {
  const now = new Date("2026-12-10T09:00:00");

  it("returns null when there is no usable roast date", () => {
    expect(bagFreshness(null, now)).toBeNull();
    expect(bagFreshness("", now)).toBeNull();
    expect(bagFreshness("not-a-date", now)).toBeNull();
  });

  it("counts days off roast from the roast date", () => {
    expect(bagFreshness("2026-12-01", now)).toEqual({ days: 9, state: "good" });
  });

  it("calls the first days resting, then good, then past", () => {
    expect(bagFreshness("2026-12-10", now)).toEqual({ days: 0, state: "resting" });
    expect(bagFreshness("2026-12-07", now)).toEqual({ days: 3, state: "resting" });
    expect(bagFreshness("2026-12-06", now)).toEqual({ days: 4, state: "good" });
    expect(bagFreshness("2026-11-10", now)).toEqual({ days: 30, state: "good" });
    expect(bagFreshness("2026-11-09", now)).toEqual({ days: 31, state: "past" });
  });

  it("uses documented boundaries", () => {
    expect(REST_DAYS).toBe(4);
    expect(PAST_DAYS).toBe(30);
  });

  it("treats a roast date in the future as unknown, not negative days", () => {
    expect(bagFreshness("2026-12-20", now)).toBeNull();
  });
});

describe("sortBags", () => {
  it("puts bags with beans first and empties last, keeping order within each", () => {
    const a = bag({ id: "a", size_g: 100 });
    const b = bag({ id: "b", size_g: 250 });
    const c = bag({ id: "c", size_g: 250 });
    const brews = [brew({ bag_id: "a", dose_g: 100 })];
    expect(sortBags([a, b, c], brews).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });

  it("handles no bags", () => {
    expect(sortBags(undefined, [])).toEqual([]);
  });
});
