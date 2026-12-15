import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'

// Metres, Y up. Station is distance along the valley axis (-Z), distinct
// from the arc length around bends. The bow of the source model is +X.
const knots = [
  [0, 0],
  [-4, 22],
  [-3, 42],
  [5, 65],
  [7, 85],
  [5, 104],
  [-5, 125],
  [-14, 144],
  [-14, 162],
  [-4, 181],
  [10, 201],
  [18, 222],
  [16, 242],
  [6, 262],
  [-7, 280],
  [-12, 297],
  [-12, 314],
  [-5, 336],
  [7, 356],
  [13, 378],
]
export const route = new CatmullRomCurve3(knots.map(([x, s]) => new Vector3(x, 0, -s)))
route.arcLengthDivisions = 8192
route.updateArcLengths()
export const length = route.getLength()
export const duration = 180
export const waterY = 0
export const draft = 0.085
export const startCave = 85
export const endCave = 314
// Shared by the flow texture and the offline river wash.
export const riffles = [25, 63, 171, 339] as const
export function riffleAt(s: number) {
  return riffles.reduce<number>((a, b) => a + Math.exp(-(((s - b) / 5) ** 2)), 0)
}
export const smooth = MathUtils.smoothstep
export const chamber = (s: number) => smooth(s, 186, 220) * (1 - smooth(s, 242, 276))

// Invert the monotone valley axis for cross-sections. Continue the river
// beyond both endpoints so the last shot has landscape past the boat.
export function center(s: number) {
  if (s < 0) return -s * 0.18
  if (s > 378) return 13 + 14 * Math.sin((s - 378) / 47)
  let lo = 0,
    hi = 1
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2
    if (-route.getPoint(t).z < s) lo = t
    else hi = t
  }
  return route.getPoint((lo + hi) / 2).x
}

// Integral of a smoothstep velocity ramp. Cruise at constant metres per
// second, with continuous acceleration at both ends of each ramp.
export function progressAt(seconds: number) {
  // Stretch two overlapping sections of the original 108-second traversal.
  // Invert a strictly increasing time map so reversals and seeks are identical.
  if (seconds <= 0) return 0
  if (seconds >= duration) return 1
  let low = 0,
    high = 108
  for (let i = 0; i < 40; i++) {
    const t = (low + high) * 0.5
    const clock = t + 42 * smooth(t, 19, 93) + 30 * smooth(t, 49, 76)
    if (clock < seconds) low = t
    else high = t
  }
  const u = (low + high) / 216,
    ramp = 0.075
  const t = Math.min(u, 1 - u)
  const x = t / ramp
  const distance = t < ramp ? ramp * x * x * x * (1 - 0.5 * x) : t - ramp / 2
  return u <= 0.5 ? distance / (1 - ramp) : 1 - distance / (1 - ramp)
}

export function poseAt(progress: number) {
  const p = route.getPointAt(progress)
  const s = -p.z
  // Symmetric arc-length sample avoids local heading noise and seek history.
  const forward = (span: number) =>
    route
      .getPointAt(Math.min(1, progress + span / length))
      .sub(route.getPointAt(Math.max(0, progress - span / length)))
      .normalize()
  const heading = forward(2.4)
  const ahead = route.getPointAt(Math.min(1, progress + 12 / length)).sub(p)
  const gaze = forward(5)
    .lerp(ahead.normalize(), 0.38 * smooth(1 - progress, 0, 0.04))
    .normalize()
  const daylight = 1 - smooth(s, 78, 106) + smooth(s, 286, 320)
  const reveal = chamber(s)
  const hull = p.clone().setY(waterY - draft)
  const eye = p.clone().addScaledVector(heading, -0.72).setY(1.12)
  gaze.y = 0.012 + 0.188 * smooth(s, 186, 224) * (1 - smooth(s, 230, 265))
  const target = eye.clone().addScaledVector(gaze, 12)
  return { p, s, hull, heading, eye, target, daylight, reveal, yaw: Math.atan2(-heading.z, heading.x) }
}
