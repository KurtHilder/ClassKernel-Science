import { describe, expect, it } from "vitest";
import { BEACON_SRC, GOATCOUNTER_ENDPOINT, GOATCOUNTER_SRC, beaconAttributes, countsVisits, goatCounterAttributes, viewPath } from "./analytics";

describe("visit counts", () => {
  it("counts visits to the live site only", () => {
    expect(countsVisits("kurthilder.github.io")).toBe(true);
    for (const host of ["localhost", "127.0.0.1", "github.io", "someone.github.io", "kurthilder.github.io.example.com"]) {
      expect(countsVisits(host), host).toBe(false);
    }
  });

  it("adds Cloudflare's script as its Web Analytics page gives it", () => {
    const attrs = beaconAttributes();
    expect(attrs.type).toBe("module");
    expect(attrs.src).toBe(BEACON_SRC);
    expect(BEACON_SRC).toBe("https://static.cloudflareinsights.com/beacon.min.js");
    expect(JSON.parse(attrs["data-cf-beacon"])).toEqual({ token: expect.stringMatching(/^[0-9a-f]{32}$/) });
  });

  it("adds GoatCounter's script for the site's GoatCounter, counting only the views the site sends it", () => {
    const attrs = goatCounterAttributes();
    expect(attrs.src).toBe(GOATCOUNTER_SRC);
    expect(GOATCOUNTER_SRC).toBe("https://gc.zgo.at/count.js");
    expect(attrs["data-goatcounter"]).toBe(GOATCOUNTER_ENDPOINT);
    expect(GOATCOUNTER_ENDPOINT).toBe("https://classkernel-science.goatcounter.com/count");
    expect(JSON.parse(attrs["data-goatcounter-settings"])).toEqual({ no_onload: true });
  });

  it("lists each tool's views under its own address", () => {
    expect(viewPath("/ClassKernel-Science/", null)).toBe("/ClassKernel-Science/");
    expect(viewPath("/ClassKernel-Science/", "collisions")).toBe("/ClassKernel-Science/#/collisions");
  });
});
