// What a phone needs that a stylesheet can't do (the rest is in phone.css).
// Like phone.css, it works from the tools' class names, so no tool's own file
// changes for it.

const PHONE = "(max-width: 600px)";

/** Called once, at start-up (main.tsx). */
export function startPhoneHelpers(): void {
  document.addEventListener("click", (e) => {
    if (!window.matchMedia(PHONE).matches) return;
    const target = e.target as Element | null;
    // Substances & bonds: on a phone the chosen substance's details sit above the
    // list (phone.css), so a tap on one far down the list brings them into view.
    if (target?.closest(".chemistry:not(.class-view) .sub-card")) {
      requestAnimationFrame(() => {
        const detail = document.querySelector(".chemistry .sub-detail");
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        detail?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      });
    }
  });
}
