// Where to find the creator and the code, and the access-request email,
// apart from the view so they can be tested in Node. ClassKernel Science's own.

/** The source code, on GitHub. */
export const REPO_URL = "https://github.com/KurtHilder/ClassKernel-Science";
/** Where problems are reported and ideas suggested: the repository's issues, opening on its templates. */
export const ISSUES_URL = `${REPO_URL}/issues/new/choose`;
/** The MIT licence the code is shared under. */
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
/** The privacy notice on GitHub (PRIVACY.md); the site shows the same text (PrivacyNotice.tsx). */
export const PRIVACY_URL = `${REPO_URL}/blob/main/PRIVACY.md`;

/** The creator's address, for access requests and anything else. */
export const CONTACT_EMAIL = "classkernel@protonmail.com";

/** When the privacy notice last changed: the same date heads PRIVACY.md (a unit test checks). */
export const PRIVACY_UPDATED = "18 December 2026";

export const REQUEST_SUBJECT = "ClassKernel Science: request for full access";

/** The access-request email's text, ready to fill in; the tool that was tapped, if any, is already named. */
export function requestBody(toolName?: string): string {
  return [
    "Hi,",
    "",
    "I'd like full access to ClassKernel Science.",
    "",
    "Name: ",
    "School or organisation: ",
    "School or work email (if not the one I'm writing from): ",
    "",
    "Optional, but it helps make the tools better:",
    "Role (teacher / student / other): ",
    "Subjects and grades: ",
    `Tools I'd like to use: ${toolName ?? ""}`,
    "What I'd change or add: ",
    "",
    "Thank you",
  ].join("\r\n");
}

/** The "Email the creator" link: a new email in the visitor's own email app, addressed and filled in. */
export function requestMailto(toolName?: string): string {
  const query = `subject=${encodeURIComponent(REQUEST_SUBJECT)}&body=${encodeURIComponent(requestBody(toolName))}`;
  return `mailto:${CONTACT_EMAIL}?${query}`;
}
