import { useEffect, useState } from "react";

/** Draws the tool again when the window changes size or a phone is turned. The number returned changes each time. */
export function useWindowSize(): number {
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const changed = () => setChanges((n) => n + 1);
    window.addEventListener("resize", changed);
    return () => window.removeEventListener("resize", changed);
  }, []);
  return changes;
}
