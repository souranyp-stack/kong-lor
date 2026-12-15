import { Euler, MathUtils, Quaternion, Vector3, Vector4 } from 'three'
import { draft, duration, length, poseAt, progressAt, waterY } from './route.ts'

// Amplitude (m), wave vector in XZ (radians/m), angular frequency (rad/s).
// The surface shader reads these same coefficients. Short ripples only
// perturb the reflection, as the long hull averages those wavelengths out.
export const swell = [
  new Vector4(0.015, 0.41, 0.14, 1.38),
  new Vector4(0.011, -0.31, 0.32, 0.97),
  new Vector4(0.006, 0.69, -0.18, 1.57),
]
export function surfaceY(x: number, z: number, time: number) {
  let y = waterY
  for (const wave of swell) y += wave.x * Math.sin(wave.y * x + wave.z * z + wave.w * time)
  return y
}

// Local +X points toward the bow. These coordinates are relative to the
// keel origin on both decoded boat LODs.
export const output = new Vector3(-4.016, 0.681, -0.107)
export const hub = new Vector3(-7.34, -0.18, -0.11)
export const bladeRadius = 0.126
export function rideAt(seconds: number) {
  const time = MathUtils.clamp(seconds, 0, duration)
  const progress = progressAt(time)
  const pose = poseAt(progress)
  const { p, heading } = pose
  const speed =
    time === 0 || time === duration
      ? 0
      : ((progressAt(time + 0.025) - progressAt(time - 0.025)) * length) / 0.05
  const power = MathUtils.clamp(speed / 4.07, 0, 1)
  const beam = new Vector3(-heading.z, 0, heading.x)
  const height = (fore: number, side = 0) =>
    surfaceY(p.x + heading.x * fore + beam.x * side, p.z + heading.z * fore + beam.z * side, time)
  const mid = height(0),
    bow = height(2.55),
    stern = height(-2.55)
  const heave = (mid * 2 + bow + stern) * 0.25
  // Aft engine weight and a small rise under power. Dynamic pitch
  // still follows the difference in surface height over the waterline.
  const trim = 0.006 + 0.003 * power
  const pitch = trim + Math.atan2(bow - stern, 5.1)
  const cross = height(0, -0.5) - height(0, 0.5)
  const roll = Math.atan(cross) * 0.82
  const yaw = pose.yaw + cross * 0.28 + (bow - stern) * 0.056
  const rotation = new Quaternion().setFromEuler(new Euler(roll, yaw, pitch, 'YZX'))
  const hull = p.clone().setY(heave - draft)
  const toWorld = (v: Vector3) => v.clone().applyQuaternion(rotation).add(hull)
  const drive = toWorld(output),
    prop = toWorld(hub)
  // Solve for the water intersection of the tilted drive, even on a crest.
  let fraction = 0.69
  for (let i = 0; i < 4; i++) {
    const q = drive.clone().lerp(prop, fraction)
    fraction = (drive.y - surfaceY(q.x, q.z, time)) / (drive.y - prop.y)
  }
  const entry = drive.clone().lerp(prop, fraction)
  const thrustX = output.x + (hub.x - output.x) * fraction

  // The hips stay over the same bench. A slight weight shift follows the
  // changing cross slope. Let the neck compensate for some of the heel.
  const sway = roll * 0.93 + 0.009 * Math.sin(time * 1.21) * (0.35 + 0.65 * power)
  const seat = toWorld(new Vector3(-0.72 + pitch * 0.9, 1.12 + draft, sway))
  const gaze = pose.target.clone().sub(pose.eye)
  const yawDrift = yaw - pose.yaw
  gaze.applyAxisAngle(new Vector3(0, 1, 0), yawDrift * 0.78)
  gaze.y += 12 * (0.065 + pitch * 0.46 + 0.08 * roll)
  const look = seat.clone().add(gaze)
  // A deliberate scan overlaid with smaller head movements, independent
  // of seek order. Both the reflected streak and the actual lamp use it.
  const scan =
    0.52 * Math.sin(0.48 * time + 0.36) +
    0.19 * Math.sin(0.94 * time) +
    0.039 * Math.sin(2.27 * time + 0.31 * Math.sin(1.12 * time)) +
    0.018 * Math.sin(3.17 * time) +
    roll
  return {
    scan,
    time,
    progress,
    p,
    s: pose.s,
    heading,
    daylight: pose.daylight,
    reveal: pose.reveal,
    speed,
    power,
    heave,
    pitch,
    roll,
    yaw,
    rotation,
    hull,
    drive,
    prop,
    entry,
    thrustX,
    seat,
    look,
  }
}
export type RidePose = ReturnType<typeof rideAt>

// Two editorial cuts keep the driver in a distant rear-quarter shot.
// The underlying ride clock, track, heave and wake run through both cuts.
export const wideIn = 8,
  wideOut = 14
export function viewAt(pose: RidePose, coverage: boolean, aspect: number) {
  const { seat, look, rotation, hull, roll, time } = pose
  const portrait = aspect < 1
  if (!coverage || time < wideIn || time >= wideOut)
    return {
      eye: seat.clone(),
      target: look.clone(),
      blend: 0,
      fov: portrait ? 76 : 61,
      bank: roll * 0.32,
    }
  const t = (time - 12) / (wideOut - wideIn)
  const offset = portrait ? new Vector3(-12.45, 2.95, -5.04) : new Vector3(-13.15, 2.76, -5.18)
  offset.applyAxisAngle(new Vector3(0, 1, 0), 0.115 * t)
  offset.y -= 0.34 * t
  const eye = offset.applyQuaternion(rotation).add(hull)
  const target = new Vector3(portrait ? 0.75 : -2.35, 1.08, 0).applyQuaternion(rotation).add(hull)
  return { eye, target, blend: 1, fov: portrait ? 73 : 46, bank: 0 }
}
