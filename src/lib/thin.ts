/** A reading: when it was taken, and what it was. */
type Reading = [t: number, value: number];

/**
 * The readings of a graph, fewer of them once there are more than `most`, so that a run left on for a whole lesson
 * costs no more to draw than a short one. The first and last readings are kept, all those up to `whole` seconds too,
 * and the rest are spread evenly over the run: about `most` / 2 are left, more than a screen can show apart.
 */
export function thin(readings: Reading[], whole = 0, most = 2000): Reading[] {
  if (readings.length <= most) return readings;
  const end = readings[readings.length - 1][0];
  const gap = (end - readings[0][0]) / (most / 2);
  let last = -Infinity;
  return readings.filter(([t], i) => {
    const keep = t <= whole || t - last >= gap * (1 - 1e-9) || i === readings.length - 1;
    if (keep) last = t;
    return keep;
  });
}
