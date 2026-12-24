import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECURITY_POLICY, withSecurityPolicy } from "./security-policy";

describe("the page's security policy", () => {
  it("allows scripts from the site and the two visit counters only, and none written inside the page", () => {
    const scripts = SECURITY_POLICY.split("; ").find((rule) => rule.startsWith("script-src "));
    expect(scripts).toBe("script-src 'self' https://static.cloudflareinsights.com https://gc.zgo.at");
    expect(SECURITY_POLICY).toContain("connect-src 'self' https://cloudflareinsights.com https://classkernel-science.goatcounter.com;");
  });

  it("goes into index.html before anything the page loads, and never quietly goes missing", () => {
    const page = withSecurityPolicy(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
    const policy = page.indexOf('http-equiv="Content-Security-Policy"');
    expect(policy).toBeGreaterThan(0);
    expect(policy).toBeLessThan(page.search(/<(link|script)/));
    expect(() => withSecurityPolicy("<html></html>")).toThrow();
  });
});
