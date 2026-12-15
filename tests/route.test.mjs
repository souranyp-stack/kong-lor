import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Triangle, Vector3 } from 'three'
import { duration, length, poseAt, progressAt, route, waterY, draft } from '../src/route.ts'
import { rideAt, viewAt, surfaceY, bladeRadius } from '../src/motion.ts'
import { landscape } from '../src/valley.ts'
import { makeTerrain } from '../src/terrain.ts'

const bytes = readFileSync('public/models/boat/longtail_boat.glb')
const model = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
const pos = model.accessors[model.meshes[0].primitives[0].attributes.POSITION]
const size = pos.max.map((v, i) => v - pos.min[i])
assert(Math.abs(size[0] - 8.5) < 0.01 && size[2] < 1.12)
const span = Math.max(-pos.min[0], pos.max[0])
const envelope = Math.hypot(Math.max(-pos.min[2], pos.max[2]), size[1] / 2)
const { bank, ridges } = landscape()
const terrain = { ...makeTerrain(), bank, ridges }
const bins = new Map()
let count = 0
for (const geo of Object.values(terrain)) {
  const a = geo.getAttribute('position')
  for (let i = 0; i < (geo.index?.count ?? a.count); i += 3) {
    const tri = new Triangle(
      ...[0, 1, 2].map((j) => new Vector3().fromBufferAttribute(a, geo.index?.getX(i + j) ?? i + j)),
    )
    const box = new Box3().setFromPoints([tri.a, tri.b, tri.c])
    count++
    if (box.min.y > 6) continue
    for (let k = Math.floor(-box.max.z - 5); k <= Math.ceil(-box.min.z + 5); k++) {
      if (!bins.has(k)) bins.set(k, [])
      bins.get(k).push({ tri, box })
    }
  }
}
const closest = new Vector3()
function clearance(point) {
  let d = 5
  for (const { tri, box } of bins.get(Math.floor(-point.z)) ?? []) {
    if (box.distanceToPoint(point) >= d) continue
    d = Math.min(d, tri.closestPointToPoint(point, closest).distanceTo(point))
  }
  return d
}
let camera = Infinity,
  hull = Infinity,
  maxStep = 0,
  maxEyeStep = 0,
  maxTurn = 0,
  last = null
assert.equal(progressAt(0), 0)
assert.equal(progressAt(duration), 1)
assert.equal(duration, 180)
let shaft = Infinity,
  propDepth = Infinity,
  minDraft = Infinity,
  dryFloor = Infinity
let maxAngles = [0, 0, 0],
  maxHeave = 0,
  maxCoverageStep = 0,
  maxCoverageTurn = 0
const samples = duration * 60
for (let i = 0; i <= samples; i++) {
  const pose = rideAt(i / 60)
  const { p, heading, seat: eye, look: target, drive, prop, entry, time, rotation } = pose
  const water = (v) => surfaceY(v.x, v.z, time)
  const world = (x, y, z = 0) => new Vector3(x, y, z).applyQuaternion(rotation).add(pose.hull)
  assert(eye.y > water(eye) + 1)
  assert(Math.abs(entry.y - water(entry)) < 0.00001)
  assert(drive.y > water(drive) + 0.45)
  propDepth = Math.min(propDepth, water(prop) - prop.y - bladeRadius)
  const yawDrift = pose.yaw - Math.atan2(-heading.z, heading.x)
  maxAngles = [pose.pitch, pose.roll, yawDrift].map((ang, j) =>
    Math.max(maxAngles[j], (Math.abs(ang) * 180) / Math.PI),
  )
  maxHeave = Math.max(maxHeave, Math.abs(pose.heave - waterY))
  // Keel heights rounded up and interior floor rounded down at the
  // centreline, sampled from the decoded 8.5 m mesh, in metres.
  for (const [x, keel, floor] of [
    [-2, 0.04, 0.15],
    [-1, 0.017, 0.135],
    [0, 0.01, 0.126],
    [1, 0.01, 0.125],
    [2, 0.05, 0.147],
  ]) {
    const low = world(x, keel),
      high = world(x, floor)
    minDraft = Math.min(minDraft, water(low) - low.y)
    dryFloor = Math.min(dryFloor, high.y - water(high))
  }
  for (let j = 0; j <= 16; j++) {
    const point = drive.clone().lerp(prop, j / 16)
    // Radius includes the blade tip and station spacing.
    shaft = Math.min(shaft, clearance(point) - 0.19)
  }
  const views = [16 / 9, 9 / 16].map((aspect) => viewAt(pose, true, aspect))
  for (const [j, view] of views.entries()) {
    camera = Math.min(camera, clearance(view.eye))
    const localEye = view.eye.clone().sub(pose.hull).applyQuaternion(rotation.clone().invert())
    assert(localEye.y > pos.max[1] + 0.1, 'eye intersects boat envelope')
    if (last) {
      const prev = last.views[j]
      if (prev.blend !== view.blend) {
        assert([8, 14].includes(time), 'unexpected coverage cut')
        continue
      }
      maxCoverageStep = Math.max(maxCoverageStep, view.eye.distanceTo(prev.eye))
      maxCoverageTurn = Math.max(
        maxCoverageTurn,
        view.target.clone().sub(view.eye).angleTo(prev.target.clone().sub(prev.eye)),
      )
    }
  }
  if (last) {
    assert(p.z <= last.p.z)
    maxStep = Math.max(maxStep, p.distanceTo(last.p))
    maxEyeStep = Math.max(maxEyeStep, eye.distanceTo(last.eye))
    assert(heading.angleTo(last.heading) < 0.01)
    assert(Math.abs(heading.length() - 1) < 1e-7)
    assert(world(1, 0).sub(pose.hull).angleTo(heading) < 0.02)
    maxTurn = Math.max(maxTurn, target.clone().sub(eye).angleTo(last.target.clone().sub(last.eye)))
  }
  camera = Math.min(camera, clearance(eye))
  // Cover the whole boat bounding box with overlapping spheres. The
  // enclosing radius includes the half-distance between stations.
  const radius = Math.hypot(envelope, span / 10)
  for (let j = -5; j <= 5; j++) {
    const point = world((j * span) / 5, (pos.max[1] + pos.min[1]) / 2)
    hull = Math.min(hull, clearance(point) - radius)
  }
  last = { p, heading, eye, target, views }
}
console.log({
  samples: samples + 1,
  triangles: count,
  length,
  duration,
  camera,
  hull,
  maxStep,
  maxEyeStep,
  maxTurn,
  draft,
  shaft,
  propDepth,
  minDraft,
  dryFloor,
  maxAngles,
  maxHeave,
  maxCoverageStep,
  maxCoverageTurn,
})
assert(camera > 0.5 && hull > 0.25, 'rock clearance failure')
assert(maxStep < 0.08 && maxEyeStep < 0.08 && maxTurn < 0.01, 'discontinuous movement')
assert(route.getPointAt(0).distanceTo(route.getPointAt(1)) > 370)
assert(progressAt(1 / 60) * length < 1e-5 && (1 - progressAt(duration - 1 / 60)) * length < 1e-5)
const at = (t) => poseAt(progressAt(t))
const saved = [21.125, 45, 105, 155].map(at)
assert(saved[0].s < 85 && saved[1].daylight === 0 && saved[2].reveal === 1 && saved[3].daylight > 0)
assert.deepEqual([155, 105, 45, 21.125].map(at), saved.reverse())

assert(at(27).s > 85 && at(156).s < 314)

assert(
  shaft > 0.25 && propDepth > 0.045 && minDraft > 0.008 && dryFloor > 0.012,
  'water or drive clearance failure',
)
assert(maxHeave < 0.035 && Math.max(...maxAngles) < 1, 'excessive rocking')
assert(maxCoverageStep < 0.17 && maxCoverageTurn < 0.012, 'camera jump')
assert.deepEqual(
  [0, 10, 18, 180].map((t) => viewAt(rideAt(t), true, 16 / 9).blend),
  [0, 1, 0, 0],
)
assert.deepEqual(viewAt(rideAt(12), false, 16 / 9).eye, rideAt(12).seat)
assert(rideAt(0).power === 0 && rideAt(180).power === 0)
const first = rideAt(10.5)
rideAt(121)
assert.deepEqual(rideAt(10.5), first)

// The static current field must follow the winding centreline and respond locally
// to submerged rocks. A rewind must give byte-identical flow data.
const { riverFlow } = await import('../src/riverFlow.ts')
const { center } = await import('../src/route.ts')
const rock = new Vector3(center(25) - 5, -25, 1.1)
const flow = riverFlow([rock])
const field = flow.image.data
assert.deepEqual(field, riverFlow([rock]).image.data)
function currentAt(s, x = center(s)) {
  const k = 4 * (Math.floor((s + 32) * 4) * 512 + Math.floor(((x + 48) * 512) / 96))
  return field.slice(k, k + 4)
}
for (let s = 0; s <= 378; s += 2) {
  const [u, v] = currentAt(s)
  const dx = (center(s + 0.4) - center(s - 0.4)) / 0.8
  assert(v < 128 && Math.abs((u - 128) / (128 - v) - dx) < 0.22, 'current deviates from spline')
}
assert(currentAt(25)[3] > currentAt(10)[3], 'missing riffle')
assert(currentAt(25, rock.x + 1.1)[2] > 160 && currentAt(25)[2] === 0, 'rock eddy not localized')
flow.dispose()
