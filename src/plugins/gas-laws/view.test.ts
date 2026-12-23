import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GasLaws from "./GasLaws";

describe("the note on the model", () => {
  it("does not say R is on the data sheet: it isn't", () => {
    const text = renderToStaticMarkup(createElement(GasLaws));
    expect(text).toContain("with R = 8,31 J·K⁻¹·mol⁻¹ and T = θ + 273. The gas takes");
    expect(text).not.toContain("data sheet");
  });
});
