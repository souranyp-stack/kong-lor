import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { center } from '../src/route.ts'
import { shore, bedHeight } from '../src/valley.ts'
import { rideAt, surfaceY, viewAt } from '../src/motion.ts'
import { makeSchools, sampleFish, orientFish } from '../src/school.ts'
import { flight } from '../src/swifts.ts'

const schools = makeSchools()
const again = makeSchools()
const obj = new Object3D(),
  v = new Vector3(),
  p = obj.position
const clearance = {
  surface: Infinity,
  bed: Infinity,
  bank: Infinity,
  boatAxis: Infinity,
  birds: Infinity,
  air: Infinity,
}
let shallowest = Infinity,
  deepest = 0,
  closestDriver = Infinity
let fastest = 0,
  count = 0,
  large = 0,
  passing = 0,
  swimming = 0,
  near = 0,
  far = 0
for (const [i, school] of schools.entries()) {
  assert(school.end < 60 || school.start > 140)
  count += school.members.length
  for (const [j, m] of school.members.entries()) {
    assert.deepEqual(m.track, again[i].members[j].track)
    if (m.big) large++
    const at = (t) => [sampleFish(school, t, m, p, v), ...p, ...v]
    const reference = at(school.start + 3.41)
    at(school.end)
    assert.deepEqual(at(school.start + 3.41), reference)
  }
  const axis = new Vector3(),
    forward = new Vector3()
  for (let k = 0; k < school.members[0].track.length / 7; k++) {
    const t = school.start + k / 24
    const b = rideAt(t)
    for (const m of school.members) {
      const phase = sampleFish(school, t, m, p, v)
      orientFish(obj, v, phase)
      forward.set(-1, 0, 0).applyQuaternion(obj.quaternion)
      assert(forward.dot(v) / v.length() > 0.99999)
      const depth = surfaceY(p.x, p.z, t) - p.y
      shallowest = Math.min(shallowest, depth)
      deepest = Math.max(deepest, depth)
      const station = -p.z,
        lateral = p.x - center(station)
      clearance.bank = Math.min(clearance.bank, shore(station, Math.sign(lateral)) - Math.abs(lateral))
      // Full dorsal height allowance plus the vertical effect of pitch at the ends.
      const height = (0.215 + Math.abs(forward.y) * 0.5) * m.length
      clearance.surface = Math.min(clearance.surface, surfaceY(p.x, p.z, t) - p.y - height)
      clearance.bed = Math.min(clearance.bed, p.y - height - bedHeight(station, lateral))
      axis.subVectors(p, b.p).setY(0)
      axis.addScaledVector(b.heading, -Math.max(-7.4, Math.min(4.25, axis.dot(b.heading))))
      clearance.boatAxis = Math.min(clearance.boatAxis, axis.length())
      fastest = Math.max(fastest, v.length())
      if (axis.length() < 3 && b.power > 0.8) {
        passing += v.length()
        near++
      }
      if (axis.length() > 10) {
        swimming += v.length()
        far++
      }
    }
  }
}
let min = Infinity,
  max = 0
for (let f = 0; f <= 25 * 60; f++) {
  const t = f / 60
  const boat = rideAt(t)
  assert.equal(viewAt(boat, false, 16 / 9).blend, 0)
  assert.equal(viewAt(boat, true, 16 / 9).blend > 0, t >= 8 && t < 14)
  for (const aspect of [16 / 9, 9 / 16]) {
    const view = viewAt(boat, true, aspect)
    if (view.blend === 0) assert.deepEqual(view.eye, boat.seat)
    else {
      assert.equal(view.blend, 1)
      const stern = new Vector3(-3.123, 0.92, 0.013).applyQuaternion(boat.rotation).add(boat.hull)
      closestDriver = Math.min(closestDriver, stern.distanceTo(view.eye))
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = flight(i, t)
    clearance.air = Math.min(clearance.air, a.y)
    const speed = a.distanceTo(flight(i, t + 0.01)) * 100
    min = Math.min(min, speed)
    max = Math.max(max, speed)
    for (let j = i + 1; j < 6; j++)
      clearance.birds = Math.min(clearance.birds, a.distanceTo(flight(j, t)))
  }
}
assert(closestDriver > 10 && deepest - shallowest > 0.55)
console.log({
  shallowest,
  deepest,
  closestDriver,
  count,
  large,
  clearance,
  fastest,
  cruise: swimming / far,
  scatter: passing / near,
  min,
  max,
})
assert(clearance.surface > 0 && clearance.bed > 0.112 && clearance.bank > 2)
assert(clearance.boatAxis > 0.88)
assert(passing / near > (1.4 * swimming) / far && fastest > 1)
assert(clearance.birds > 0.38 && clearance.air > 2.7 && min > 4 && max < 18)
