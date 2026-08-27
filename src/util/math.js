export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// shortest signed angle difference a->b, in radians, range (-PI, PI]
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// move `current` toward `target` by at most `maxStep`
export function approach(current, target, maxStep) {
  const d = target - current;
  if (Math.abs(d) <= maxStep) return target;
  return current + Math.sign(d) * maxStep;
}

// normalise a heading (radians) to [0, TAU)
export function wrapAngle(a) {
  a %= TAU;
  return a < 0 ? a + TAU : a;
}

// compass bearing (0=N, 90=E) from a heading where 0 rad points toward -Z (north)
export function headingToBearing(headingRad) {
  return wrapAngle(headingRad) * RAD;
}

export const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function bearingToCardinal(deg) {
  return CARDINALS[Math.round(wrapAngle(deg * DEG) * RAD / 45) % 8];
}
