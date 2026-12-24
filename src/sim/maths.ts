// SMALL MATHS HELPERS

export const DEG = Math.PI / 180;

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, value: number): number {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// A smooth line through four numbers, between the second and the third.
export function smoothLine(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

// Moves a value towards a target by at most the given amount.
export function approach(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(value + amount, target);
  return Math.max(value - amount, target);
}

// The shortest signed turn from one angle to another, in radians.
export function angleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  return delta;
}

export function turnTowards(from: number, to: number, amount: number): number {
  return from + clamp(angleDelta(from, to), -amount, amount);
}

// Headings are measured so that 0 points along positive z and a quarter turn points along positive
// x.
export function headingOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

export function distance(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}
