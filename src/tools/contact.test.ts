import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL, ISSUES_URL, LICENSE_URL, PRIVACY_UPDATED, REPO_URL, REQUEST_SUBJECT, requestBody, requestMailto } from "./contact";

describe("contact and the access-request email", () => {
  it("points to the code, its issues and its licence on GitHub", () => {
    expect(REPO_URL).toBe("https://github.com/KurtHilder/ClassKernel-Science");
    expect(ISSUES_URL).toBe("https://github.com/KurtHilder/ClassKernel-Science/issues/new/choose");
    expect(LICENSE_URL).toBe("https://github.com/KurtHilder/ClassKernel-Science/blob/main/LICENSE");
    expect(CONTACT_EMAIL).toBe("classkernel@protonmail.com");
  });

  it("opens a new email to the creator, with the subject and the form filled in", () => {
    const link = new URL(requestMailto("Circuit builder"));
    expect(link.protocol).toBe("mailto:");
    expect(link.pathname).toBe(CONTACT_EMAIL);
    expect(link.searchParams.get("subject")).toBe(REQUEST_SUBJECT);
    const body = link.searchParams.get("body")!;
    expect(body).toBe(requestBody("Circuit builder"));
    for (const line of ["Name: ", "School or organisation: ", "Role (teacher / student / other): ", "Subjects and grades: ", "What I'd change or add: "]) {
      expect(body).toContain(line);
    }
    expect(body).toContain("Tools I'd like to use: Circuit builder");
    // Lines end the way email expects, and spaces are %20, not +.
    expect(body).toContain("\r\n");
    expect(requestMailto()).not.toContain("+");
  });

  it("leaves the tools line blank when no tool was tapped", () => {
    expect(requestBody()).toContain("Tools I'd like to use: \r\n");
  });

  it("keeps the site's privacy notice and PRIVACY.md on the same date", () => {
    const md = readFileSync(new URL("../../PRIVACY.md", import.meta.url), "utf8");
    expect(md).toContain(`Last updated ${PRIVACY_UPDATED}`);
  });
});
