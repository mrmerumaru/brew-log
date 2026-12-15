import { describe, it, expect } from "vitest";
import { cleanProps } from "./eventProps";

describe("cleanProps", () => {
  it("keeps primitives", () => {
    expect(cleanProps({ first: true, count: 3, method: "Pourover" })).toEqual({
      first: true,
      count: 3,
      method: "Pourover",
    });
  });

  it("drops anything that is not a primitive", () => {
    expect(
      cleanProps({ a: { x: 1 }, b: [1, 2], c: null, d: undefined, e: () => {}, f: NaN }),
    ).toEqual({});
  });

  it("caps strings and drops blanks", () => {
    const long = "x".repeat(200);
    expect(cleanProps({ notes: long, empty: "   " })).toEqual({ notes: "x".repeat(60) });
  });

  it("only accepts identifier-shaped keys", () => {
    expect(cleanProps({ "has space": 1, ok_key: 2, "1nope": 4 })).toEqual({ ok_key: 2 });
  });

  it("stops at eight keys", () => {
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(cleanProps(many))).toHaveLength(8);
  });

  it("returns an empty object for nothing", () => {
    expect(cleanProps()).toEqual({});
    expect(cleanProps(null)).toEqual({});
    expect(cleanProps("nope")).toEqual({});
  });
});
