import { describe, it, expect } from "vitest";
import { legalPage } from "./legalRoute";

describe("legalPage", () => {
  it("finds the two pages", () => {
    expect(legalPage("/privacy")).toBe("privacy");
    expect(legalPage("/terms")).toBe("terms");
  });

  it("tolerates a trailing slash, case and the Indonesian path", () => {
    expect(legalPage("/Privacy/")).toBe("privacy");
    expect(legalPage("/ketentuan")).toBe("terms");
    expect(legalPage("/privasi")).toBe("privacy");
    expect(legalPage("/syarat-ketentuan/")).toBe("terms");
  });

  it("leaves the app's own routes alone", () => {
    for (const p of ["/", "", "/index.html", "/history", "/privacy-policy", "/terms2"]) {
      expect(legalPage(p)).toBeNull();
    }
  });

  it("copes with no argument", () => {
    expect(legalPage()).toBeNull();
  });
});
