import { describe, expect, it } from "vitest";
import { formatFixed, formatNumber, formatSigFigs, parseDecimal, superscript } from "./numbers";

describe("classroom number formatting", () => {
  it("writes numbers the South African way", () => {
    expect(formatNumber(1234)).toBe("1 234"); // grouped with a non-breaking space
    expect(formatNumber(12.5)).toBe("12,5");
    expect(formatNumber(0.05)).toBe("0,05");
    expect(formatNumber(-3.456, 1)).toBe("-3,5");
  });

  it("quotes a measured value to three significant figures", () => {
    expect(formatSigFigs(9.80665)).toBe("9,81");
    expect(formatSigFigs(0.0123456)).toBe("0,0123");
    expect(formatSigFigs(1234.5)).toBe("1 230");
    // Trailing zeros a teacher wouldn't write are trimmed.
    expect(formatSigFigs(2)).toBe("2");
  });

  it("falls back to scientific notation once the exponent runs away", () => {
    expect(formatSigFigs(6.02e23)).toBe("6,02 × 10²³");
    expect(formatSigFigs(1.6e-19)).toBe("1,6 × 10⁻¹⁹");
    expect(formatSigFigs(Number.NaN)).toBe("—");
  });

  it("writes exponents as superscripts", () => {
    expect(superscript(-2)).toBe("⁻²");
    expect(superscript(10)).toBe("¹⁰");
  });
});

describe("fixed-decimal values", () => {
  it("keeps the trailing zeros, so a rounded R² doesn't read as exact", () => {
    expect(formatFixed(0.99997, 4)).toBe("1,0000");
    expect(formatFixed(0.9, 4)).toBe("0,9000");
    expect(formatFixed(1234.5, 1)).toBe("1 234,5");
    expect(formatFixed(Number.NaN, 2)).toBe("—");
  });

  it("drops the minus sign of a number that rounds to 0, and keeps every other", () => {
    expect(formatFixed(-0.001, 2)).toBe("0,00");
    expect(formatFixed(-0.4, 0)).toBe("0");
    expect(formatFixed(-0.006, 2)).toBe("-0,01");
    expect(formatFixed(-1234.5, 1)).toBe("-1 234,5");
  });
});

describe("reading a typed number", () => {
  it("takes the decimal comma or point, spaces between thousands and a proper minus", () => {
    expect(parseDecimal("1,5")).toBe(1.5);
    expect(parseDecimal("1.5")).toBe(1.5);
    expect(parseDecimal(" 0,05 ")).toBe(0.05);
    expect(parseDecimal("1 000")).toBe(1000);
    expect(parseDecimal("1\u00a0234,5")).toBe(1234.5);
    expect(parseDecimal("−2")).toBe(-2);
    expect(parseDecimal("-2,5")).toBe(-2.5);
    expect(parseDecimal(",5")).toBe(0.5);
  });

  it("gives nothing for half-typed or impossible text, so the box waits for the rest", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("-")).toBeNull();
    expect(parseDecimal("1,2,3")).toBeNull();
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal("-3", false)).toBeNull();
  });

  it("reads back what formatNumber writes", () => {
    for (const n of [0.1, 25, 1234.5, -7.25, 0.0001]) expect(parseDecimal(formatNumber(n, 4))).toBe(n);
  });
});
